import { z } from "zod";
import { LIMITS, type Spell, type SrdSpellOverride } from "./spells.ts";
import type { ActiveDeckRecord, DeckEntry, SavedDeck } from "./deck.ts";

const noteText = z.string().trim().max(LIMITS.META_MAX).optional();
export const componentNoteSchema = z
  .strictObject({ verbal: noteText, somatic: noteText })
  .transform(({ verbal, somatic }) => ({
    ...(verbal ? { verbal } : {}),
    ...(somatic ? { somatic } : {}),
  }));
export type ComponentNote = z.infer<typeof componentNoteSchema>;

export const componentNotesSchema = z
  .record(
    z
      .string()
      .regex(/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/)
      .max(35),
    componentNoteSchema,
  )
  .transform((records) => {
    const notes = Object.entries(records).filter(([, note]) => note.verbal || note.somatic);
    return notes.length ? Object.fromEntries(notes) : undefined;
  })
  .optional();
export type ComponentNotes = NonNullable<z.infer<typeof componentNotesSchema>>;

export function withComponentNotes(spell: Spell, notes?: ComponentNote): Spell {
  const { components } = spell;
  const verbal = components.verbal ? notes?.verbal : undefined;
  const somatic = components.somatic ? notes?.somatic : undefined;
  const changedVerbal = verbal && verbal !== components.verbalDescription;
  const changedSomatic = somatic && somatic !== components.somaticDescription;
  if (!changedVerbal && !changedSomatic) return spell;
  return {
    ...spell,
    components: {
      ...components,
      ...(changedVerbal ? { verbalDescription: verbal } : {}),
      ...(changedSomatic ? { somaticDescription: somatic } : {}),
    },
  };
}

export function migrateLegacyComponentNotes(
  overrides: readonly SrdSpellOverride[],
  activeDeck: ActiveDeckRecord | undefined,
  savedDecks: SavedDeck[],
) {
  const notesBySpell = new Map<string, ComponentNotes>();
  for (const { spellId, locale, verbalDescription, somaticDescription } of overrides) {
    const parsed = componentNotesSchema.safeParse({
      [locale]: { verbal: verbalDescription, somatic: somaticDescription },
    });
    if (parsed.success && parsed.data) {
      notesBySpell.set(spellId, { ...notesBySpell.get(spellId), ...parsed.data });
    }
  }
  const migrateEntries = (entries: DeckEntry[]) => {
    const migrated = entries.map((entry) => {
      const notes = entry.reference.source === "SRD-5.2.1" && notesBySpell.get(entry.spellId);
      return notes
        ? { ...entry, componentNotes: { ...structuredClone(notes), ...entry.componentNotes } }
        : entry;
    });
    return migrated.some((entry, index) => entry !== entries[index]) ? migrated : entries;
  };

  let active = activeDeck;
  if (activeDeck) {
    const entries = migrateEntries(activeDeck.entries);
    const baseline = activeDeck.baseline;
    const baselineEntries = baseline && migrateEntries(baseline.entries);
    if (entries !== activeDeck.entries || baselineEntries !== (baseline && baseline.entries)) {
      active = {
        ...activeDeck,
        entries,
        revision: activeDeck.revision + 1,
        baseline: baseline && baselineEntries ? { ...baseline, entries: baselineEntries } : null,
      };
    }
  }
  return {
    activeDeck: active,
    savedDecks: savedDecks.map((deck) => {
      const entries = migrateEntries(deck.entries);
      return entries === deck.entries ? deck : { ...deck, entries };
    }),
  };
}
