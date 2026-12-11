import { beforeEach, describe, expect, it } from "vite-plus/test";
import Dexie from "dexie";
import { db, SpellCardsDatabase } from "@/db/database.ts";
import {
  DeckConflictError,
  addEntry,
  clearEntries,
  getActiveDeck,
  makeEntry,
  mutateActiveDeck,
  removeEntry,
  removeEntries,
  repairEntry,
  saveEntryComponentNotes,
  replaceEntryWithSpell,
  reorderEntries,
  reorderMatchingEntries,
} from "@/db/active-deck.ts";
import {
  SavedDeckConflictError,
  deleteSavedDeck,
  listSavedDecks,
  loadSavedDeck,
  newActiveDeck,
  renameActiveDeck,
  saveAssociatedDeck,
  saveNewDeck,
} from "@/db/saved-decks.ts";
import { deleteCustomSpell, putCustomSpell, restoreDeletedSpell } from "@/db/custom-spells.ts";
import { isDeckDirty, type ActiveDeckRecord, type DeckEntry, type SavedDeck } from "@/domain/deck";
import { readCollectionSnapshot } from "@/db/collection-state.ts";
import type { CardFitMode } from "@/domain/spells";
import { makeCustomSpell } from "@/test/fixtures/spells.ts";

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("active deck persistence", () => {
  it("lazily creates the singleton at revision 0", async () => {
    const deck = await getActiveDeck();
    expect(deck.id).toBe("active");
    expect(deck.revision).toBe(0);
    expect(deck.baseline).toBeNull();
  });

  it("increments revision on each successful mutation", async () => {
    const first = await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("srd-x", "SRD-5.2.1", "X")],
    }));
    expect(first.revision).toBe(1);
    const second = await mutateActiveDeck(1, (current) => removeEntry(current, "nope"));
    expect(second.revision).toBe(2);
  });

  it("aborts stale writes with a conflict error", async () => {
    await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    await expect(mutateActiveDeck(0, (current) => current)).rejects.toBeInstanceOf(
      DeckConflictError,
    );
  });

  it("removes selected IDs in one revision and preserves the saved snapshot and survivor order", async () => {
    const entries = ["a", "b", "c", "d"].map((id) => makeEntry(id, "Custom", id));
    await mutateActiveDeck(0, (current) => ({ ...current, entries }));
    const { active, savedDeck } = await saveNewDeck(1, "Saved");
    const remaining = await mutateActiveDeck(active.revision, (current) =>
      removeEntries(current, new Set([entries[2].entryId, entries[0].entryId])),
    );
    expect(remaining.revision).toBe(active.revision + 1);
    expect(remaining.entries).toEqual([entries[1], entries[3]]);
    expect(remaining.baseline).toEqual(active.baseline);
    expect(await listSavedDecks()).toEqual([savedDeck]);
  });

  it("applies table order once to matching slots while retaining the saved snapshot", async () => {
    const entries = ["a", "b", "c", "d"].map((id) => makeEntry(id, "Custom", id));
    await mutateActiveDeck(0, (current) => ({ ...current, entries }));
    const { active, savedDeck } = await saveNewDeck(1, "Saved");
    const ids = [entries[3].entryId, entries[0].entryId];
    const applyOrder = (current: typeof active) => reorderMatchingEntries(current, ids);
    const reordered = await mutateActiveDeck(active.revision, applyOrder);
    expect(reordered.revision).toBe(active.revision + 1);
    expect(reordered.entries).toEqual([entries[3], entries[1], entries[2], entries[0]]);
    expect(reordered.baseline).toEqual(active.baseline);
    expect(await listSavedDecks()).toEqual([savedDeck]);
    await expect(mutateActiveDeck(active.revision, applyOrder)).rejects.toBeInstanceOf(
      DeckConflictError,
    );
    expect(await mutateActiveDeck(reordered.revision, applyOrder)).toEqual(reordered);
  });

  it("rolls back when the mutator throws", async () => {
    await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    await expect(
      mutateActiveDeck(1, () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const deck = await getActiveDeck();
    expect(deck.revision).toBe(1);
    expect(deck.entries).toHaveLength(1);
  });

  it("trims names without silently slicing overlong values", async () => {
    const deck = await mutateActiveDeck(0, (current) => ({ ...current, name: "  Trimmed  " }));
    expect(deck.name).toBe("Trimmed");
    await expect(
      mutateActiveDeck(deck.revision, (current) => ({ ...current, name: "x".repeat(121) })),
    ).rejects.toThrow("Deck name must be 1-120 characters.");
  });

  it("reorders entries deterministically", async () => {
    const deck = await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [
        makeEntry("srd-a", "SRD-5.2.1", "A"),
        makeEntry("srd-b", "SRD-5.2.1", "B"),
        makeEntry("srd-c", "SRD-5.2.1", "C"),
      ],
    }));
    const reordered = reorderEntries(deck, 0, 2);
    expect(reordered.entries.map((entry) => entry.spellId)).toEqual(["srd-b", "srd-c", "srd-a"]);
  });

  it("does not add a second entry for the same spell", async () => {
    const deck = await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    const next = addEntry(deck, makeEntry("srd-a", "SRD-5.2.1", "A copy"));
    expect(next).toBe(deck);
    expect(next.entries).toHaveLength(1);
  });

  it("does not write a new revision for a duplicate add", async () => {
    const deck = await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    const unchanged = await mutateActiveDeck(deck.revision, (current) =>
      addEntry(current, makeEntry("srd-a", "SRD-5.2.1", "A again")),
    );
    expect(unchanged.revision).toBe(deck.revision);
    expect(unchanged.entries).toHaveLength(1);
  });

  it("does not write a new revision when clearing an empty deck", async () => {
    const deck = await getActiveDeck();
    const unchanged = await mutateActiveDeck(deck.revision, (current) => clearEntries(current));
    expect(unchanged.revision).toBe(deck.revision);
  });

  it("normalizes duplicate entries before persisting", async () => {
    const deck = await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [
        makeEntry("srd-a", "SRD-5.2.1", "A"),
        makeEntry("srd-b", "SRD-5.2.1", "B"),
        makeEntry("srd-a", "SRD-5.2.1", "A again"),
      ],
    }));
    expect(deck.entries.map((entry) => entry.spellId)).toEqual(["srd-a", "srd-b"]);
  });

  it("does not repair an entry to a spell already in the deck", async () => {
    const deck = await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A"), makeEntry("missing", "SRD-5.2.1", "Missing")],
    }));
    const repaired = repairEntry(deck, deck.entries[1].entryId, {
      spellId: "srd-a",
      reference: { source: "SRD-5.2.1", name: "A" },
    });
    expect(repaired).toBe(deck);
  });
});

describe("replaceEntryWithSpell", () => {
  async function seedDeck() {
    return mutateActiveDeck(0, (current) => ({
      ...current,
      name: "Deck A",
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A"), makeEntry("srd-b", "SRD-5.2.1", "B")],
    }));
  }

  const copyTarget = {
    spellId: "custom-copy",
    reference: { source: "Custom" as const, name: "B copy" },
  };

  it("preserves entry ID, position, and fit mode", async () => {
    const deck = await seedDeck();
    const entry = deck.entries[1];
    const result = replaceEntryWithSpell(
      deck,
      { name: "Deck A" },
      entry.entryId,
      "srd-b",
      copyTarget,
    );
    expect(result.status).toBe("replaced");
    if (result.status !== "replaced") return;

    const replaced = result.deck.entries[1];
    expect(replaced.entryId).toBe(entry.entryId);
    expect(replaced.fitMode).toBe(entry.fitMode);
    expect(replaced.spellId).toBe("custom-copy");
    expect(replaced.reference).toEqual({ source: "Custom", name: "B copy" });
    expect(result.deck.entries[0]).toEqual(deck.entries[0]);
    expect(result.deck.revision).toBe(deck.revision);
  });

  it("reports a missing entry id", async () => {
    const deck = await seedDeck();
    const result = replaceEntryWithSpell(deck, { name: "Deck A" }, "nope", "srd-a", copyTarget);
    expect(result).toEqual({ status: "missing" });
  });

  it("reports a rebound or non-SRD entry as missing", async () => {
    const deck = await seedDeck();
    const rebound = replaceEntryWithSpell(
      deck,
      { name: "Deck A" },
      deck.entries[0].entryId,
      "srd-z",
      copyTarget,
    );
    expect(rebound).toEqual({ status: "missing" });

    const customDeck = await mutateActiveDeck(deck.revision, (current) => ({
      ...current,
      entries: [makeEntry("custom-a", "Custom", "Custom A")],
    }));
    const nonSrd = replaceEntryWithSpell(
      customDeck,
      { name: "Deck A" },
      customDeck.entries[0].entryId,
      "custom-a",
      copyTarget,
    );
    expect(nonSrd).toEqual({ status: "missing" });
  });

  it("reports a duplicate target without changing the deck", async () => {
    const deck = await seedDeck();
    const result = replaceEntryWithSpell(
      deck,
      { name: "Deck A" },
      deck.entries[1].entryId,
      "srd-b",
      { spellId: "srd-a", reference: { source: "Custom", name: "A copy" } },
    );
    expect(result).toEqual({ status: "duplicate" });
  });

  it("rejects a different deck identity even with matching entry ids", async () => {
    const deck = await seedDeck();
    const entry = deck.entries[0];
    const result = replaceEntryWithSpell(
      deck,
      { name: "Deck B" },
      entry.entryId,
      "srd-a",
      copyTarget,
    );
    expect(result).toEqual({ status: "deck-changed" });

    const associated = await mutateActiveDeck(deck.revision, (current) => ({
      ...current,
      savedDeckId: "saved-1",
    }));
    const identityMismatch = replaceEntryWithSpell(
      associated,
      { name: "Deck A", savedDeckId: "saved-2" },
      entry.entryId,
      "srd-a",
      copyTarget,
    );
    expect(identityMismatch).toEqual({ status: "deck-changed" });
  });

  it("aborts a replacement with a stale expected revision", async () => {
    const deck = await seedDeck();
    const entry = deck.entries[0];
    await mutateActiveDeck(deck.revision, (current) => ({ ...current, name: "Deck B" }));

    await expect(
      mutateActiveDeck(deck.revision, (current) => {
        const result = replaceEntryWithSpell(
          current,
          { name: "Deck A" },
          entry.entryId,
          "srd-a",
          copyTarget,
        );
        return result.status === "replaced" ? result.deck : current;
      }),
    ).rejects.toBeInstanceOf(DeckConflictError);
  });

  it("leaves the baseline and saved decks untouched", async () => {
    await seedDeck();
    const created = await saveNewDeck(1, "Deck A");
    const deck = await getActiveDeck();
    const entry = deck.entries[0];
    const savedBefore = await listSavedDecks();

    const next = await mutateActiveDeck(deck.revision, (current) => {
      const result = replaceEntryWithSpell(
        current,
        { name: current.name, savedDeckId: current.savedDeckId },
        entry.entryId,
        "srd-a",
        copyTarget,
      );
      return result.status === "replaced" ? result.deck : current;
    });

    expect(next.savedDeckId).toBe(created.savedDeck.id);
    expect(next.baseline).toEqual(deck.baseline);
    expect(await listSavedDecks()).toEqual(savedBefore);
  });
});

describe("saved decks", () => {
  it("save-new binds the active deck and baseline", async () => {
    await mutateActiveDeck(0, (current) => ({
      ...current,
      name: "My Deck",
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    const result = await saveNewDeck(1, "My Deck");
    expect(result.savedDeck.revision).toBe(1);
    expect(result.active.savedDeckId).toBe(result.savedDeck.id);
    expect(result.active.baseline?.name).toBe("My Deck");
    expect(result.active.baseline?.savedRevision).toBe(1);
    expect(result.active.revision).toBe(2);
  });

  it("associated Save updates only the associated snapshot and advances both revisions", async () => {
    const created = await saveNewDeck(0, "Deck");
    await mutateActiveDeck(created.active.revision, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    const activeBefore = await getActiveDeck();
    const result = await saveAssociatedDeck(activeBefore.revision);
    expect(result.changed).toBe(true);
    expect(result.savedDeck?.id).toBe(created.savedDeck.id);
    expect(result.savedDeck?.revision).toBe(2);
    expect(result.active.baseline?.savedRevision).toBe(2);
    expect(result.active.revision).toBe(activeBefore.revision + 1);
    expect((await db.savedDecks.get(created.savedDeck.id))?.revision).toBe(2);
  });

  it("associated Save leaves another snapshot with the same name unchanged", async () => {
    const first = await saveNewDeck(0, "Same name");
    const second = await saveNewDeck(first.active.revision, "Same name");
    await mutateActiveDeck(second.active.revision, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    await saveAssociatedDeck((await getActiveDeck()).revision);
    expect((await db.savedDecks.get(first.savedDeck.id))?.revision).toBe(1);
    expect((await db.savedDecks.get(second.savedDeck.id))?.revision).toBe(2);
  });

  it("associated Save is a no-op when the deck is clean", async () => {
    const created = await saveNewDeck(0, "Deck");
    const result = await saveAssociatedDeck(created.active.revision);
    expect(result.changed).toBe(false);
    expect(result.savedDeck).toBeNull();
    expect(result.active.revision).toBe(created.active.revision);
  });

  it("rejects stale saved-snapshot revisions", async () => {
    const created = await saveNewDeck(0, "Deck");
    await mutateActiveDeck(created.active.revision, (current) => ({
      ...current,
      name: "Changed",
    }));
    const external = await db.savedDecks.get(created.savedDeck.id);
    if (!external) throw new Error("expected saved deck");
    await db.savedDecks.put({ ...external, revision: 2 });
    await expect(saveAssociatedDeck((await getActiveDeck()).revision)).rejects.toBeInstanceOf(
      SavedDeckConflictError,
    );
  });

  it("rejects saving when the associated snapshot was deleted", async () => {
    const created = await saveNewDeck(0, "Deck");
    await mutateActiveDeck(created.active.revision, (current) => ({
      ...current,
      name: "Changed",
    }));
    await db.savedDecks.delete(created.savedDeck.id);
    await expect(saveAssociatedDeck((await getActiveDeck()).revision)).rejects.toBeInstanceOf(
      SavedDeckConflictError,
    );
  });

  it("loads a saved snapshot and replaces the active deck", async () => {
    await mutateActiveDeck(0, (current) => ({
      ...current,
      name: "Saved",
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    const created = await saveNewDeck(1, "Saved");
    await mutateActiveDeck(created.active.revision, (current) => ({ ...current, name: "Edited" }));
    const loaded = await loadSavedDeck((await getActiveDeck()).revision, created.savedDeck.id);
    expect(loaded.changed).toBe(true);
    expect(loaded.active.name).toBe("Saved");
    expect(loaded.active.baseline?.name).toBe("Saved");
    expect(loaded.active.baseline?.savedRevision).toBe(1);
    expect(loaded.active.instanceId).toBeTruthy();
    const renamed = await renameActiveDeck(loaded.active.revision, "Renamed");
    expect(renamed.active.instanceId).toBe(loaded.active.instanceId);
    const replaced = await newActiveDeck(renamed.active.revision);
    expect(replaced.active.instanceId).not.toBe(loaded.active.instanceId);
  });

  it("reopening an identical snapshot is a no-op", async () => {
    const created = await saveNewDeck(0, "Saved");
    const loaded = await loadSavedDeck(created.active.revision, created.savedDeck.id);
    expect(loaded.changed).toBe(false);
    expect(loaded.active.revision).toBe(created.active.revision);
  });

  it("reopening a changed snapshot refreshes the active deck", async () => {
    const created = await saveNewDeck(0, "Saved");
    const stored = await db.savedDecks.get(created.savedDeck.id);
    if (!stored) throw new Error("expected saved deck");
    await db.savedDecks.put({ ...stored, revision: 2, name: "Renamed externally" });
    const loaded = await loadSavedDeck(created.active.revision, created.savedDeck.id);
    expect(loaded.changed).toBe(true);
    expect(loaded.active.name).toBe("Renamed externally");
    expect(loaded.active.baseline?.savedRevision).toBe(2);
  });

  it("deduplicates a saved snapshot when loading it", async () => {
    await db.savedDecks.put({
      id: "saved-duplicates",
      name: "Duplicates",
      updatedAt: 1,
      revision: 1,
      entries: [
        makeEntry("srd-a", "SRD-5.2.1", "A"),
        makeEntry("srd-b", "SRD-5.2.1", "B"),
        makeEntry("srd-a", "SRD-5.2.1", "A again"),
      ],
    });
    const loaded = await loadSavedDeck(0, "saved-duplicates");
    expect(loaded.active.entries.map((entry) => entry.spellId)).toEqual(["srd-a", "srd-b"]);
    expect(loaded.active.baseline?.entries.map((entry) => entry.spellId)).toEqual([
      "srd-a",
      "srd-b",
    ]);
  });

  it("clears the active association when deleting the linked saved deck", async () => {
    const created = await saveNewDeck(0, "Deck");
    const after = await deleteSavedDeck(
      created.active.revision,
      created.savedDeck.id,
      created.savedDeck.revision,
    );
    expect(after.changed).toBe(true);
    expect(after.active.savedDeckId).toBeUndefined();
    expect(Object.hasOwn(after.active, "savedDeckId")).toBe(false);
    expect(after.active.baseline).toBeNull();
    expect(after.active.revision).toBe(created.active.revision + 1);
    expect(await listSavedDecks()).toHaveLength(0);
  });

  it("deleting a non-associated snapshot leaves the active deck unchanged", async () => {
    const first = await saveNewDeck(0, "First");
    const second = await saveNewDeck(first.active.revision, "Second");
    const after = await deleteSavedDeck(
      second.active.revision,
      first.savedDeck.id,
      first.savedDeck.revision,
    );
    expect(after.changed).toBe(false);
    expect(after.active.savedDeckId).toBe(second.savedDeck.id);
    expect(after.active.revision).toBe(second.active.revision);
    expect(await db.savedDecks.get(first.savedDeck.id)).toBeUndefined();
    expect(await db.savedDecks.get(second.savedDeck.id)).toBeDefined();
  });

  it("aborts deletion for a stale saved revision", async () => {
    const created = await saveNewDeck(0, "Deck");
    await expect(
      deleteSavedDeck(
        created.active.revision,
        created.savedDeck.id,
        created.savedDeck.revision + 1,
      ),
    ).rejects.toBeInstanceOf(SavedDeckConflictError);
    expect(await db.savedDecks.get(created.savedDeck.id)).toBeDefined();
  });

  it("new deck blanks the workspace and retains saved snapshots", async () => {
    const created = await saveNewDeck(0, "Keep me");
    await mutateActiveDeck(created.active.revision, (current) => ({
      ...current,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    }));
    const result = await newActiveDeck((await getActiveDeck()).revision);
    expect(result.changed).toBe(true);
    expect(result.active.name).toBe("");
    expect(result.active.entries).toHaveLength(0);
    expect(result.active.savedDeckId).toBeUndefined();
    expect(Object.hasOwn(result.active, "savedDeckId")).toBe(false);
    expect(result.active.baseline).toBeNull();
    expect(await db.savedDecks.get(created.savedDeck.id)).toBeDefined();
  });

  it("new deck is a no-op on an already blank workspace", async () => {
    const deck = await getActiveDeck();
    const result = await newActiveDeck(deck.revision);
    expect(result.changed).toBe(false);
    expect(result.active.revision).toBe(deck.revision);
  });

  it("renames unassociated decks, allowing the empty name", async () => {
    const named = await renameActiveDeck(0, "  Named  ");
    expect(named.changed).toBe(true);
    expect(named.active.name).toBe("Named");
    const blank = await renameActiveDeck(named.active.revision, "   ");
    expect(blank.active.name).toBe("");
    const unchanged = await renameActiveDeck(blank.active.revision, "");
    expect(unchanged.changed).toBe(false);
  });

  it("rejects invalid associated renames without writing", async () => {
    const created = await saveNewDeck(0, "Deck");
    await expect(renameActiveDeck(created.active.revision, "  ")).rejects.toThrow(
      "Deck name must be 1-120 characters.",
    );
    await expect(renameActiveDeck(created.active.revision, "x".repeat(121))).rejects.toThrow(
      "Deck name must be 1-120 characters.",
    );
    const deck = await getActiveDeck();
    expect(deck.name).toBe("Deck");
    expect(deck.revision).toBe(created.active.revision);
  });

  it("rename keeps the baseline and saved snapshot untouched", async () => {
    const created = await saveNewDeck(0, "Deck");
    const renamed = await renameActiveDeck(created.active.revision, "Renamed");
    expect(renamed.active.baseline?.name).toBe("Deck");
    expect(renamed.active.baseline?.savedRevision).toBe(1);
    expect((await db.savedDecks.get(created.savedDeck.id))?.name).toBe("Deck");
  });
});

describe("custom spell deletion and undo", () => {
  it("removes the spell and all matching active entries atomically", async () => {
    const spell = makeCustomSpell({ id: "custom-1" });
    await putCustomSpell(spell);
    await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [
        makeEntry("custom-1", "Custom", "Custom Spell"),
        makeEntry("srd-a", "SRD-5.2.1", "A"),
        makeEntry("custom-1", "Custom", "Custom Spell"),
      ],
    }));
    const deletion = await deleteCustomSpell(1, "custom-1");
    expect(deletion).not.toBeNull();
    expect(deletion?.activeEntries).toHaveLength(1);
    const deck = await getActiveDeck();
    expect(deck.entries.map((entry) => entry.spellId)).toEqual(["srd-a"]);
    expect(deck.revision).toBe(2);
    expect(await db.customSpells.get("custom-1")).toBeUndefined();
  });

  it("restores the spell and entries at original positions", async () => {
    const spell = makeCustomSpell({ id: "custom-1" });
    await putCustomSpell(spell);
    await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [
        makeEntry("srd-a", "SRD-5.2.1", "A"),
        makeEntry("custom-1", "Custom", "Custom Spell"),
        makeEntry("srd-b", "SRD-5.2.1", "B"),
      ],
    }));
    const deletion = await deleteCustomSpell(1, "custom-1");
    expect(deletion).not.toBeNull();
    if (!deletion) return;
    const restored = await restoreDeletedSpell(deletion, deletion.activeRevisionAfter);
    expect(restored.entries.map((entry) => entry.spellId)).toEqual(["srd-a", "custom-1", "srd-b"]);
    expect(await db.customSpells.get("custom-1")).toBeDefined();
  });

  it("refuses undo after an intervening active-deck edit", async () => {
    const spell = makeCustomSpell({ id: "custom-1" });
    await putCustomSpell(spell);
    await mutateActiveDeck(0, (current) => ({
      ...current,
      entries: [makeEntry("custom-1", "Custom", "Custom Spell")],
    }));
    const deletion = await deleteCustomSpell(1, "custom-1");
    if (!deletion) throw new Error("expected deletion");
    await mutateActiveDeck(deletion.activeRevisionAfter, (current) => ({
      ...current,
      name: "Changed",
    }));
    await expect(
      restoreDeletedSpell(deletion, deletion.activeRevisionAfter),
    ).rejects.toBeInstanceOf(DeckConflictError);
  });
});

async function createLegacyDatabase(name: string): Promise<Dexie> {
  const legacy = new Dexie(name);
  legacy.version(1).stores({
    customSpells: "id, name, updatedAt",
    savedDecks: "id, updatedAt",
    activeDeck: "id",
  });
  await legacy.open();
  return legacy;
}

describe("database migration", () => {
  it("upgrades a v1 database, dedupes entries, and normalizes saved revisions", async () => {
    const name = `spell-cards-migration-${Date.now()}`;
    const legacy = await createLegacyDatabase(name);
    await legacy.table("customSpells").put(makeCustomSpell({ id: "c1" }));
    const duplicateEntries = [
      makeEntry("srd-a", "SRD-5.2.1", "A"),
      makeEntry("srd-b", "SRD-5.2.1", "B"),
      makeEntry("srd-a", "SRD-5.2.1", "A again"),
    ];
    await legacy.table("activeDeck").put({
      id: "active",
      name: "Legacy",
      entries: duplicateEntries,
      revision: 3,
      baseline: null,
    });
    await legacy.table("savedDecks").put({
      id: "saved-1",
      name: "Saved legacy",
      updatedAt: 1,
      revision: 0,
      entries: duplicateEntries,
    });
    legacy.close();

    const upgraded = new SpellCardsDatabase(name);
    await upgraded.open();
    try {
      expect(await upgraded.customSpells.get("c1")).toBeDefined();
      expect(await upgraded.table("collectionSrdSpellOverrides").count()).toBe(0);
      const active = await upgraded.activeDeck.get("active");
      expect(active?.entries.map((entry) => entry.spellId)).toEqual(["srd-a", "srd-b"]);
      expect(active?.revision).toBe(4);
      const saved = await upgraded.savedDecks.get("saved-1");
      expect(saved?.entries.map((entry) => entry.spellId)).toEqual(["srd-a", "srd-b"]);
      expect(saved?.revision).toBe(1);
    } finally {
      upgraded.close();
      await Dexie.delete(name);
    }
  });

  it("promotes legacy auto-shrink entries to automatic fitting", async () => {
    const name = `spell-cards-migration-fit-${Date.now()}`;
    const legacy = await createLegacyDatabase(name);
    const entries: DeckEntry[] = [
      {
        entryId: "e1",
        spellId: "srd-a",
        fitMode: "auto-shrink",
        reference: { source: "SRD-5.2.1", name: "A" },
      },
    ];
    await legacy.table("savedDecks").put({
      id: "saved-fit",
      name: "Fit",
      updatedAt: 1,
      revision: 1,
      entries,
    });
    await legacy.table("activeDeck").put({
      id: "active",
      name: "Fit",
      savedDeckId: "saved-fit",
      entries,
      revision: 2,
      baseline: { name: "Fit", entries },
    });
    legacy.close();

    const upgraded = new SpellCardsDatabase(name);
    await upgraded.open();
    try {
      const active = await upgraded.activeDeck.get("active");
      expect(active?.entries[0]?.fitMode).toBe("auto");
      expect(active?.baseline?.entries[0]?.fitMode).toBe("auto");
      expect(active?.baseline?.savedRevision).toBe(1);
      expect(active?.revision).toBe(3);
      const saved = await upgraded.savedDecks.get("saved-fit");
      expect(saved?.entries[0]?.fitMode).toBe("auto");
      expect(saved?.revision).toBe(1);
    } finally {
      upgraded.close();
      await Dexie.delete(name);
    }
  });

  describe("retired multi-card fitting", () => {
    const automatic = [makeEntry("srd-b", "SRD-5.2.1", "B"), makeEntry("srd-a", "SRD-5.2.1", "A")];
    const retired = [
      { ...automatic[0], fitMode: "multi-card" as unknown as CardFitMode },
      automatic[1],
    ];
    const supported: DeckEntry[] = [{ ...automatic[0], fitMode: "auto-shrink" }, automatic[1]];

    it.each([
      {
        scenario: "normalizes active, baseline, and saved entries and keeps the deck clean",
        entries: retired,
        baselineEntries: retired,
        savedEntries: retired,
        revision: 4,
        dirty: false,
      },
      {
        scenario: "normalizes a saved snapshot without revising the associated active deck",
        entries: automatic,
        baselineEntries: automatic,
        savedEntries: retired,
        revision: 3,
        dirty: false,
      },
      {
        scenario: "preserves records already using supported modes",
        entries: supported,
        baselineEntries: supported,
        savedEntries: supported,
        revision: 3,
        dirty: false,
      },
      {
        scenario: "normalizes a baseline-only change and clears the retired fit difference",
        entries: automatic,
        baselineEntries: retired,
        savedEntries: retired,
        revision: 4,
        dirty: false,
      },
      {
        scenario: "keeps the active deck dirty when the name also differs",
        entries: retired,
        baselineEntries: automatic,
        savedEntries: automatic,
        name: "Unsaved name",
        revision: 4,
        dirty: true,
      },
      {
        scenario: "keeps an unassociated working deck dirty",
        entries: retired,
        baselineEntries: null,
        savedEntries: automatic,
        name: "",
        revision: 4,
        dirty: true,
      },
    ])("$scenario", async ({ entries, baselineEntries, savedEntries, name, revision, dirty }) => {
      const databaseName = `spell-cards-migration-retired-fit-${crypto.randomUUID()}`;
      const legacy = new Dexie(databaseName);
      legacy.version(8).stores({
        customSpells: "collectionWriteGuard, name, updatedAt",
        savedDecks: "collectionWriteGuard, updatedAt",
        activeDeck: "collectionWriteGuard",
        srdSpellOverrides: "collectionWriteGuard, spellId, locale",
        collectionCustomSpells: "id, name, updatedAt",
        collectionSavedDecks: "id, updatedAt",
        collectionActiveDeck: "id",
        collectionSrdSpellOverrides: "[spellId+locale], spellId, locale",
        collectionMetadata: "id",
        personalBackgrounds: "id",
      });
      const saved: SavedDeck = {
        id: "saved-fit",
        name: "Fit",
        updatedAt: 42,
        revision: 5,
        entries: savedEntries,
      };
      const active: ActiveDeckRecord = {
        id: "active",
        name: name ?? saved.name,
        savedDeckId: baselineEntries === null ? undefined : saved.id,
        entries,
        revision: 3,
        baseline:
          baselineEntries === null
            ? null
            : { name: saved.name, entries: baselineEntries, savedRevision: saved.revision },
      };

      const upgraded = new SpellCardsDatabase(databaseName);
      try {
        await legacy.open();
        await legacy.table("collectionActiveDeck").put(active);
        await legacy.table("collectionSavedDecks").put(saved);
        legacy.close();

        await upgraded.open();
        const storedActive = await upgraded.activeDeck.get(active.id);
        const storedSaved = await upgraded.savedDecks.get(saved.id);
        if (!storedActive || !storedSaved) throw new Error("Expected migrated deck records");
        expect(storedActive).toEqual({
          ...active,
          entries: entries === supported ? supported : automatic,
          revision,
          baseline:
            active.baseline === null
              ? null
              : {
                  ...active.baseline,
                  entries: baselineEntries === supported ? supported : automatic,
                },
        });
        expect(storedSaved).toEqual({
          ...saved,
          entries: savedEntries === supported ? supported : automatic,
        });
        expect(isDeckDirty(storedActive)).toBe(dirty);
        if (storedActive.baseline !== null) {
          expect(storedActive.savedDeckId).toBe(storedSaved.id);
          expect(storedActive.baseline.savedRevision).toBe(storedSaved.revision);
        }
        expect(upgraded.table("activeDeck").schema.primKey.keyPath).toBe("collectionWriteGuard");
      } finally {
        legacy.close();
        upgraded.close();
        await Dexie.delete(databaseName);
      }
    });
  });

  it("verifies a legacy association whose baseline matches its snapshot", async () => {
    const name = `spell-cards-migration-match-${Date.now()}`;
    const legacy = await createLegacyDatabase(name);
    const entries = [makeEntry("srd-a", "SRD-5.2.1", "A")];
    await legacy.table("savedDecks").put({
      id: "saved-match",
      name: "Legacy",
      updatedAt: 1,
      revision: 0,
      entries,
    });
    await legacy.table("activeDeck").put({
      id: "active",
      name: "Legacy",
      savedDeckId: "saved-match",
      entries,
      revision: 3,
      baseline: { name: "Legacy", entries },
    });
    legacy.close();

    const upgraded = new SpellCardsDatabase(name);
    await upgraded.open();
    try {
      const active = await upgraded.activeDeck.get("active");
      expect(active?.baseline?.savedRevision).toBe(1);
      expect(active?.revision).toBe(3);
    } finally {
      upgraded.close();
      await Dexie.delete(name);
    }
  });

  it("leaves the token absent when a legacy association cannot be verified", async () => {
    const name = `spell-cards-migration-mismatch-${Date.now()}`;
    const legacy = await createLegacyDatabase(name);
    await legacy.table("savedDecks").put({
      id: "saved-mismatch",
      name: "Current snapshot",
      updatedAt: 1,
      revision: 2,
      entries: [makeEntry("srd-a", "SRD-5.2.1", "A")],
    });
    await legacy.table("activeDeck").put({
      id: "active",
      name: "Legacy baseline",
      savedDeckId: "saved-mismatch",
      entries: [makeEntry("srd-b", "SRD-5.2.1", "B")],
      revision: 3,
      baseline: { name: "Legacy baseline", entries: [makeEntry("srd-b", "SRD-5.2.1", "B")] },
    });
    legacy.close();

    const upgraded = new SpellCardsDatabase(name);
    await upgraded.open();
    try {
      const active = await upgraded.activeDeck.get("active");
      expect(active?.baseline?.savedRevision).toBeUndefined();
      expect(active?.revision).toBe(3);
      expect(active?.savedDeckId).toBe("saved-mismatch");
    } finally {
      upgraded.close();
      await Dexie.delete(name);
    }
  });
});

describe("component notes persistence", () => {
  it("rejects stale drafts and leaves the revision and token untouched for unchanged notes", async () => {
    const entry = makeEntry("srd-note", "SRD-5.2.1", "Note");
    await mutateActiveDeck(0, (deck) => addEntry(deck, entry));
    const target = {
      generation: "initial",
      revision: 1,
      entryId: entry.entryId,
      spellId: entry.spellId,
      language: "en",
    };
    await saveEntryComponentNotes(target, { verbal: " First " });
    await expect(saveEntryComponentNotes(target, { verbal: "Stale" })).rejects.toBeInstanceOf(
      DeckConflictError,
    );
    const before = await readCollectionSnapshot();
    await saveEntryComponentNotes({ ...target, revision: 2 }, { verbal: " First " });
    expect(await readCollectionSnapshot()).toStrictEqual(before);
    const cleared = await saveEntryComponentNotes({ ...target, revision: 2 }, {});
    expect(cleared.entries[0]).not.toHaveProperty("componentNotes");
  });

  it("retains notes for an editable copy and clears them for a repair", () => {
    const entry = {
      ...makeEntry("srd-note", "SRD-5.2.1", "Note"),
      componentNotes: { en: { verbal: "Words" } },
    };
    const deck: ActiveDeckRecord = {
      id: "active",
      name: "Deck",
      revision: 1,
      baseline: null,
      entries: [entry],
    };
    const target = {
      spellId: "custom-copy",
      reference: { source: "Custom" as const, name: "Copy" },
    };
    const copied = replaceEntryWithSpell(
      deck,
      { name: deck.name },
      entry.entryId,
      entry.spellId,
      target,
    );
    expect(copied).toMatchObject({
      status: "replaced",
      deck: { entries: [{ componentNotes: entry.componentNotes }] },
    });
    expect(repairEntry(deck, entry.entryId, target).entries[0]).not.toHaveProperty(
      "componentNotes",
    );
  });

  it.each([false, true])(
    "migrates both languages with dirty state %s and rolls back old-client writes",
    async (dirty) => {
      const name = `component-notes-${crypto.randomUUID()}`;
      const legacy = new Dexie(name);
      legacy.version(9).stores({
        customSpells: "collectionWriteGuard, name, updatedAt",
        savedDecks: "collectionWriteGuard, updatedAt",
        activeDeck: "collectionWriteGuard",
        srdSpellOverrides: "collectionWriteGuard, spellId, locale",
        collectionCustomSpells: "id, name, updatedAt",
        collectionSavedDecks: "id, updatedAt",
        collectionActiveDeck: "id",
        collectionSrdSpellOverrides: "[spellId+locale], spellId, locale",
        collectionMetadata: "id",
        personalBackgrounds: "id",
      });
      const entry = makeEntry("srd-note", "SRD-5.2.1", "Note");
      const saved = { id: "saved", name: "Snapshot", entries: [entry], revision: 7, updatedAt: 12 };
      const active: ActiveDeckRecord = {
        id: "active",
        name: saved.name,
        savedDeckId: saved.id,
        revision: 3,
        entries: dirty ? [{ ...entry, fitMode: "auto-shrink" }] : [entry],
        baseline: { name: saved.name, entries: saved.entries, savedRevision: saved.revision },
      };
      const upgraded = new SpellCardsDatabase(name);
      try {
        await legacy.table("collectionActiveDeck").add(active);
        await legacy.table("collectionSavedDecks").bulkAdd([saved, { ...saved, id: "second" }]);
        await legacy.table("collectionMetadata").add({
          id: "collection",
          generation: "old",
          changeToken: "old",
          personalBackgroundId: "selection",
        });
        await legacy.table("collectionSrdSpellOverrides").bulkAdd([
          { spellId: entry.spellId, locale: "en", verbalDescription: "Words", updatedAt: 1 },
          { spellId: entry.spellId, locale: "de", somaticDescription: "Geste", updatedAt: 2 },
          { spellId: "srd-unmatched", locale: "en", verbalDescription: "Unused", updatedAt: 3 },
        ]);
        legacy.close();
        await upgraded.open();
        const stored = (await upgraded.activeDeck.get("active"))!;
        const notes = { en: { verbal: "Words" }, de: { somatic: "Geste" } };
        expect(stored).toMatchObject({
          revision: 4,
          savedDeckId: saved.id,
          entries: [{ componentNotes: notes }],
          baseline: { savedRevision: 7, entries: [{ componentNotes: notes }] },
        });
        expect(isDeckDirty(stored)).toBe(dirty);
        for (const deck of await upgraded.savedDecks.toArray()) {
          expect(deck).toMatchObject({ revision: 7, entries: [{ componentNotes: notes }] });
        }
        const metadata = await upgraded.collectionMetadata.get("collection");
        expect(metadata?.generation).not.toBe("old");
        expect(metadata?.changeToken).not.toBe("old");
        expect(metadata?.personalBackgroundId).toBe("selection");
        expect(await upgraded.table("collectionSrdSpellOverrides").count()).toBe(0);
        await legacy.open();
        const oldDeckTable = legacy.table("collectionActiveDeck");
        const oldMetadataTable = legacy.table("collectionMetadata");
        await expect(
          legacy.transaction("rw", oldDeckTable, oldMetadataTable, async () => {
            await oldDeckTable.put(active);
            await oldMetadataTable.put({
              id: "collection",
              generation: "old",
              changeToken: "stale",
            });
          }),
        ).rejects.toMatchObject({ name: "DataError" });
        expect(await upgraded.activeDeck.get("active")).toEqual(stored);
      } finally {
        legacy.close();
        await upgraded.delete();
      }
    },
  );
});
