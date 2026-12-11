import Dexie, { type Table } from "dexie";
import type { Spell } from "@/domain/spells";
import { migrateLegacyComponentNotes } from "@/domain/component-notes.ts";
import { newUuid } from "@/domain/ids";
import { dedupeDeckEntries, deckEntriesEqual } from "@/domain/deck";
import type { ActiveDeckRecord, DeckEntry, SavedDeck } from "@/domain/deck";
import type { PersonalBackground } from "@/cards/personal-backgrounds.ts";

export const DATABASE_NAME = "spell-cards-generator";

const DECK_STORES = {
  customSpells: "id, name, updatedAt",
  savedDecks: "id, updatedAt",
  activeDeck: "id",
  srdSpellOverrides: "[spellId+locale], spellId, locale",
};

const COLLECTION_STORES = {
  collectionCustomSpells: DECK_STORES.customSpells,
  collectionSavedDecks: DECK_STORES.savedDecks,
  collectionActiveDeck: DECK_STORES.activeDeck,
  collectionSrdSpellOverrides: DECK_STORES.srdSpellOverrides,
  collectionMetadata: "id",
};

export interface CollectionMetadata {
  id: "collection";
  generation: string;
  changeToken: string;
  personalBackgroundId?: string;
}

export class SpellCardsDatabase extends Dexie {
  get collectionMetadata(): Table<CollectionMetadata, "collection"> {
    return this.table("collectionMetadataWithNotes");
  }
  personalBackgrounds!: Table<PersonalBackground, string>;

  get customSpells(): Table<Spell, string> {
    return this.table("collectionCustomSpells");
  }

  get savedDecks(): Table<SavedDeck, string> {
    return this.table("collectionSavedDecks");
  }

  get activeDeck(): Table<ActiveDeckRecord, string> {
    return this.table("collectionActiveDeck");
  }

  constructor(name: string = DATABASE_NAME) {
    super(name);
    this.version(1).stores({
      customSpells: "id, name, updatedAt",
      savedDecks: "id, updatedAt",
      activeDeck: "id",
    });
    this.version(2).stores(DECK_STORES);
    this.version(3)
      .stores(DECK_STORES)
      .upgrade(async (tx) => {
        const activeTable = tx.table("activeDeck") as Table<ActiveDeckRecord, string>;
        const savedTable = tx.table("savedDecks") as Table<SavedDeck, string>;
        for (const deck of await activeTable.toArray()) {
          const entries = dedupeDeckEntries(deck.entries);
          const baseline =
            deck.baseline === null
              ? null
              : { ...deck.baseline, entries: dedupeDeckEntries(deck.baseline.entries) };
          if (
            entries.length !== deck.entries.length ||
            (deck.baseline !== null &&
              baseline !== null &&
              baseline.entries.length !== deck.baseline.entries.length)
          ) {
            await activeTable.put({ ...deck, entries, baseline, revision: deck.revision + 1 });
          }
        }
        for (const deck of await savedTable.toArray()) {
          const entries = dedupeDeckEntries(deck.entries);
          if (entries.length !== deck.entries.length) {
            await savedTable.put({ ...deck, entries });
          }
        }
      });
    this.version(4)
      .stores(DECK_STORES)
      .upgrade(async (tx) => {
        const activeTable = tx.table("activeDeck") as Table<ActiveDeckRecord, string>;
        const savedTable = tx.table("savedDecks") as Table<SavedDeck, string>;

        // Saved snapshots start at revision 1; anything legacy/non-positive is
        // normalized in place without touching updatedAt.
        const savedRevisions = new Map<string, number>();
        for (const deck of await savedTable.toArray()) {
          const revision = deck.revision < 1 ? 1 : deck.revision;
          if (revision !== deck.revision) {
            await savedTable.put({ ...deck, revision });
          }
          savedRevisions.set(deck.id, revision);
        }

        // Only establish an expected saved revision token when the stored
        // baseline can be verified against the associated snapshot. Otherwise
        // leave it absent so Save is blocked until Open/Save As.
        for (const deck of await activeTable.toArray()) {
          const baseline = deck.baseline;
          const savedDeckId = deck.savedDeckId;
          if (!savedDeckId || baseline === null || baseline.savedRevision !== undefined) continue;
          const saved = await savedTable.get(savedDeckId);
          if (!saved) continue;
          const revision = savedRevisions.get(saved.id) ?? saved.revision;
          if (baseline.name !== saved.name) continue;
          if (!deckEntriesEqual(baseline.entries, dedupeDeckEntries(saved.entries))) continue;
          await activeTable.put({ ...deck, baseline: { ...baseline, savedRevision: revision } });
        }
      });
    this.version(5)
      .stores(DECK_STORES)
      .upgrade(async (tx) => {
        const activeTable = tx.table("activeDeck") as Table<ActiveDeckRecord, string>;
        const savedTable = tx.table("savedDecks") as Table<SavedDeck, string>;

        // Auto-shrink was the implicit default before automatic fitting existed.
        // Promote stored entries so existing decks no longer truncate.
        const promoteAutomatic = (entries: DeckEntry[]): DeckEntry[] =>
          entries.map((entry) =>
            entry.fitMode === "auto-shrink" ? { ...entry, fitMode: "auto" as const } : entry,
          );

        for (const deck of await activeTable.toArray()) {
          const entries = promoteAutomatic(deck.entries);
          const storedBaseline = deck.baseline;
          const baseline =
            storedBaseline === null
              ? null
              : { ...storedBaseline, entries: promoteAutomatic(storedBaseline.entries) };
          const changed =
            entries.some((entry, index) => entry !== deck.entries[index]) ||
            (storedBaseline !== null &&
              baseline !== null &&
              baseline.entries.some((entry, index) => entry !== storedBaseline.entries[index]));
          if (changed) {
            await activeTable.put({ ...deck, entries, baseline, revision: deck.revision + 1 });
          }
        }
        for (const deck of await savedTable.toArray()) {
          const entries = promoteAutomatic(deck.entries);
          if (entries.some((entry, index) => entry !== deck.entries[index])) {
            await savedTable.put({ ...deck, entries });
          }
        }
      });
    this.version(6)
      .stores({
        ...COLLECTION_STORES,
        customSpells: null,
        savedDecks: null,
        activeDeck: null,
        srdSpellOverrides: null,
      })
      .upgrade(async (tx) => {
        for (const [oldStore, newStore] of [
          ["customSpells", "collectionCustomSpells"],
          ["savedDecks", "collectionSavedDecks"],
          ["activeDeck", "collectionActiveDeck"],
          ["srdSpellOverrides", "collectionSrdSpellOverrides"],
        ]) {
          await tx.table(newStore).bulkAdd(await tx.table(oldStore).toArray());
        }
      });
    // Dexie can retry an older schema with a versionless open, and patch missing
    // stores. Keep the old names and indexes, but reject old puts at the IDB key path.
    this.version(7).stores({
      ...COLLECTION_STORES,
      customSpells: "collectionWriteGuard, name, updatedAt",
      savedDecks: "collectionWriteGuard, updatedAt",
      activeDeck: "collectionWriteGuard",
      srdSpellOverrides: "collectionWriteGuard, spellId, locale",
    });
    this.version(8).stores({ personalBackgrounds: "id" });
    this.version(9)
      // Keep the deprecated stores' collectionWriteGuard key paths from version 7.
      .stores({ ...COLLECTION_STORES, personalBackgrounds: "id" })
      .upgrade(async (tx) => {
        const activeTable = tx.table("collectionActiveDeck") as Table<ActiveDeckRecord, string>;
        const savedTable = tx.table("collectionSavedDecks") as Table<SavedDeck, string>;

        // Automatic fitting already paginates when needed.
        const normalize = (entries: DeckEntry[]): DeckEntry[] =>
          entries.map((entry) =>
            (entry.fitMode as string) === "multi-card" ? { ...entry, fitMode: "auto" } : entry,
          );

        for (const deck of await activeTable.toArray()) {
          const entries = normalize(deck.entries);
          const storedBaseline = deck.baseline;
          const baseline =
            storedBaseline === null
              ? null
              : { ...storedBaseline, entries: normalize(storedBaseline.entries) };
          const changed =
            entries.some((entry, index) => entry !== deck.entries[index]) ||
            (storedBaseline !== null &&
              baseline !== null &&
              baseline.entries.some((entry, index) => entry !== storedBaseline.entries[index]));
          if (changed) {
            await activeTable.put({ ...deck, entries, baseline, revision: deck.revision + 1 });
          }
        }
        for (const deck of await savedTable.toArray()) {
          const entries = normalize(deck.entries);
          if (entries.some((entry, index) => entry !== deck.entries[index])) {
            await savedTable.put({ ...deck, entries });
          }
        }
      });
    this.version(10)
      .stores({
        collectionMetadataWithNotes: "id",
        collectionMetadata: null,
        collectionSrdSpellOverrides: null,
      })
      .upgrade(async (tx) => {
        const oldMetadata = await tx.table("collectionMetadata").get("collection");
        const activeTable = tx.table("collectionActiveDeck") as Table<ActiveDeckRecord, string>;
        const savedTable = tx.table("collectionSavedDecks") as Table<SavedDeck, string>;
        const active = await activeTable.get("active");
        const saved = await savedTable.toArray();
        const overrides = await tx.table("collectionSrdSpellOverrides").toArray();
        const migrated = migrateLegacyComponentNotes(overrides, active, saved);
        if (migrated.activeDeck && migrated.activeDeck !== active) {
          await activeTable.put(migrated.activeDeck);
        }
        await savedTable.bulkPut(
          migrated.savedDecks.filter((deck, index) => deck !== saved[index]),
        );
        await tx.table("collectionMetadataWithNotes").put({
          ...oldMetadata,
          id: "collection",
          generation: newUuid(),
          changeToken: newUuid(),
        });
      });
    // Older clients must fail their metadata put so the whole write rolls back.
    this.version(11).stores({
      collectionMetadata: "collectionWriteGuard",
      collectionSrdSpellOverrides: "collectionWriteGuard, spellId, locale",
    });
  }
}

export const db = new SpellCardsDatabase();
