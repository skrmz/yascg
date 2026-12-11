# Per-deck V/S component notes

## 1. Change type

This is a **specification change**, not a bug fix.

The current global SRD component-override behavior is intentional and documented. The change request moves verbal/somatic component descriptions from a library-global, locale-scoped override to a **deck-entry-scoped** annotation.

## 2. Current flow

- Bundled SRD data is never modified.
- Editing an SRD spell writes only `verbalDescription` / `somaticDescription` to `srdSpellOverrides`, keyed by `[spellId, locale]` — `src/components/details/CustomSpellForm.tsx:351`, `src/db/srd-overrides.ts:42`, `src/domain/spells.ts:150`.
- The override is merged into the loaded dataset at read time — `src/db/srd-overrides.ts:83`, `src/state/AppProvider.tsx:499`.
- `librarySpells` is built from the merged SRD data plus custom spells — `src/state/AppProvider.tsx:514`.
- Deck entries store only `entryId`, `spellId`, `fitMode`, and `reference` — `src/domain/deck.ts:11`.
- Deck resolution looks up the global spell map by source and ID — `src/services/data/resolution.ts:18`.
- Custom spells are also global records: editing a custom spell changes every deck that references it.

## 3. Problem

A note added to an SRD spell appears:

- in the library,
- in every deck containing that spell,
- and in any newly created deck as soon as the spell is added.

There is no way to give the same SRD spell different component notes in different decks. New decks are not blank because they inherit the global override. The current UI text confirms the intended old behavior: notes are stored “for this language”, not “for this deck” — `src/locales/en.ts:824`.

## 4. Target state

After this change:

- Verbal and somatic component notes are attached to a **deck entry**, not to the SRD spell or the global library record.
- The library and original SRD spells remain blank.
- Adding an SRD spell to a new deck creates an entry with no component notes.
- The same spell can have different V/S notes in different decks, including simultaneously saved decks.
- Notes persist through active-deck save, Save As, Open, dirty-state detection, complete backup, and restore.
- Deck cards, deck tables, print output, and the deck preview show the entry notes.
- Selecting a spell from the library shows the canonical library spell; selecting it from a deck shows the deck entry with its notes. Selection may need source or entry context to preserve this distinction.
- SRD library entries are read-only. Component-note editing is offered in a deck context, or only after the spell has been added to the active deck.
- Existing global SRD overrides are migrated into existing deck entries so old decks keep working.

## 5. Recommended implementation

Add optional notes to `DeckEntry`, preferably locale-keyed to preserve the current per-language behavior and allow lossless migration:

```ts
interface DeckEntry {
  entryId: string;
  spellId: string;
  fitMode: CardFitMode;
  reference: { source: SpellSource; name: string };
  componentNotes?: Partial<
    Record<string, { verbal?: string; somatic?: string }>
  >;
}
```

A flat `{ verbal?, somatic? }` object is acceptable if the product decision is that notes are language-independent.

Implementation direction:

1. Add a pure merge helper, e.g. `applyEntryNotes(spell, notes)`. Copy `spell.components`, set descriptions only when the corresponding component flag is true, trim values, respect `LIMITS.META_MAX`, and return the same spell reference when nothing changes.
2. Apply the merge in deck resolution so `resolvedEntries`, printing, card fitting, and table rows all see entry notes.
3. Apply the merge to `selectedSpell` as well. Selection currently resolves only from global maps — `src/state/AppProvider.tsx:519` — so deck previews would otherwise miss entry notes.
4. Add a deck mutation for saving/clearing entry notes using the existing revision/CAS path. Clear the notes object when both fields become empty.
5. Change the editor flow: “Edit component notes” writes to the active deck entry. Do not write new global `srdSpellOverrides` for this action.
6. Do not copy notes on `addSpellToDeck`; a newly added entry starts blank.
7. Update `deckEntriesEqual`, cloning, dedupe, save/open, baseline handling, and any entry serialization so notes participate correctly — `src/domain/deck.ts:126`.
8. Decide whether entry notes also overlay custom spells. Recommended: yes, so a custom spell can still have per-deck V/S notes; keep “Edit custom spell” separate from “Edit deck notes”.

## 6. Alternatives

1. **Deck-level notes map** keyed by `spellId` on the active/saved deck instead of on each entry. Functionally equivalent, but requires separate equality/clone/export handling and is more code.
2. **Keep global overrides as defaults plus entry overrides** with entry notes taking precedence. More flexible, but library records remain non-blank and new decks inherit global notes unless those records are cleared.

## 7. Migration requirements

- Migrate every existing `srdSpellOverrides` record into existing deck entries that reference the same SRD spell.
- Apply the migration to the active deck, every saved deck, and baseline entries. Otherwise decks either lose their notes or become immediately dirty after upgrade.
- Locale-keyed entry notes allow a lossless migration: copy each override under its stored `locale` into `componentNotes[locale]`.
- A flat-note model requires an explicit locale-priority decision and may discard notes for other languages.
- After migration, clear or deprecate the global override store, but keep a documented policy for older backups and custom-spell files containing `srdSpellOverrides`.
- Old deck snapshots with no `componentNotes` must remain valid.
- Old complete backups must restore correctly. If the backup version is bumped, continue accepting older versions and migrate their overrides into restored entries.
- Use a Dexie schema upgrade and the existing collection generation/revision machinery. Avoid a migration that leaves active decks dirty or causes cross-tab collection conflicts.
- Old deck JSON imports without notes must continue to work. New deck JSON exports containing notes need a compatibility decision because the deck format is strict and unversioned.

## 8. Hinderances and blockers

**Real blockers requiring product decisions:**

- How to migrate existing global overrides: copy them to every existing deck entry, which locale to use, and what to do with decks that do not contain the spell.
- How to handle `srdSpellOverrides` in older complete backups and older custom-spell JSON files. The custom-spell format has no deck context, so the field cannot be mapped to entries during import.
- Whether deck JSON export should include entry notes. The deck format is strict and unversioned; older app versions will reject unknown fields.

**Implementation work, not blockers:**

- Selection currently stores only a spell ID and resolves from global maps; deck/library selection context must be made explicit.
- Entry equality, cloning, baseline comparison, save/open, and dirty-state logic must include the new fields.
- Complete backup schema and versioning must be updated.
- `MAIN-spec` §6/§8.1, `DEVELOPMENT.md`, About text, and UI strings currently describe global locale-scoped SRD overrides and must be revised.
- Add unit coverage for merge/resolution/equality/backup and E2E coverage for same-spell-different-decks, new-deck-blank, save/open, language switching, and import/export.