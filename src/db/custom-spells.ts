import { db } from "./database.ts";
import { INITIAL_COLLECTION_GENERATION, writeCollection } from "./collection-state.ts";
import { DeckConflictError } from "./active-deck.ts";
import {
  ACTIVE_DECK_ID,
  createEmptyActiveDeck,
  dedupeDeckEntries,
  type ActiveDeckRecord,
  type DeckEntry,
} from "@/domain/deck";
import { spellSchema, type Spell } from "@/domain/spells";
import { newUuid, isReservedSrdId } from "@/domain/ids";
import { customSpellDraftDefaults } from "@/locales/labels.ts";
import { AppError, message } from "@/locales/messages.ts";

export interface CustomSpellDeletion {
  spell: Spell;
  generation: string;
  spellId: string;
  activeEntries: Array<{ index: number; entry: DeckEntry }>;
  activeRevisionAfter: number;
  at: number;
}

export function createCustomSpellDraft(language: string = "en"): Spell {
  const defaults = customSpellDraftDefaults(language);
  return {
    id: newUuid(),
    name: "",
    level: 0,
    school: "Evocation",
    castingTime: defaults.castingTime,
    range: defaults.range,
    duration: defaults.duration,
    components: {
      verbal: false,
      somatic: false,
      material: false,
    },
    concentration: false,
    ritual: false,
    classes: [],
    description: [""],
    source: "Custom",
  };
}

/**
 * Builds an unsaved custom-spell copy of any spell, preserving every field the
 * current `Spell` schema recognizes while replacing identity and dropping SRD
 * provenance markers. The copy is validated through the schema, which also
 * strips unknown fields, exactly as persistence does.
 */
export function createCustomSpellCopy(source: Spell): Spell {
  const clone = structuredClone(source);
  delete clone.sourceLabel;
  delete clone.overridden;
  clone.id = newUuid();
  clone.source = "Custom";
  clone.updatedAt = Date.now();
  return spellSchema.parse(clone);
}

function validateCustomSpell(spell: Spell): Spell {
  if (isReservedSrdId(spell.id)) {
    throw new AppError(
      message("error.customSpellReservedId"),
      'Custom spell IDs must not use the reserved "srd-" prefix.',
    );
  }
  const result = spellSchema.safeParse({
    ...spell,
    updatedAt: Date.now(),
  });
  if (!result.success) {
    const first = result.error.issues[0];
    throw new AppError(
      message("error.customSpellInvalid"),
      `Custom spell is invalid on "${first?.path.join(".") || "spell"}": ${first?.message ?? "unknown error"}`,
    );
  }
  return result.data;
}

export async function listCustomSpells(): Promise<Spell[]> {
  const spells = await db.customSpells.toArray();
  return spells.sort((a, b) => a.name.localeCompare(b.name));
}

export async function putCustomSpell(
  spell: Spell,
  generation = INITIAL_COLLECTION_GENERATION,
  expected?: Spell,
): Promise<Spell> {
  const validated = validateCustomSpell(spell);
  return writeCollection(generation, [db.customSpells], async (markChanged) => {
    if (
      expected &&
      JSON.stringify(await db.customSpells.get(validated.id)) !== JSON.stringify(expected)
    ) {
      throw new AppError(
        message("error.customSpellChanged"),
        "The custom spell changed while it was being edited.",
      );
    }
    await db.customSpells.put(validated);
    markChanged();
    return validated;
  });
}

export async function updateCustomSpell(
  spell: Spell,
  generation = INITIAL_COLLECTION_GENERATION,
): Promise<Spell> {
  return writeCollection(generation, [db.customSpells], async (markChanged) => {
    const existing = await db.customSpells.get(spell.id);
    if (!existing) {
      throw new AppError(
        message("error.customSpellNotFound", { id: spell.id }),
        `Custom spell "${spell.id}" was not found.`,
      );
    }
    const validated = validateCustomSpell(spell);
    await db.customSpells.put(validated);
    markChanged();
    return validated;
  });
}

export async function duplicateCustomSpell(
  id: string,
  generation = INITIAL_COLLECTION_GENERATION,
): Promise<Spell> {
  return writeCollection(generation, [db.customSpells], async (markChanged) => {
    const existing = await db.customSpells.get(id);
    if (!existing) {
      throw new AppError(
        message("error.customSpellNotFound", { id }),
        `Custom spell "${id}" was not found.`,
      );
    }
    const validated = spellSchema.parse({
      ...existing,
      id: newUuid(),
      name: `${existing.name} (Copy)`.slice(0, 120),
      updatedAt: Date.now(),
    });
    await db.customSpells.put(validated);
    markChanged();
    return validated;
  });
}

/**
 * Atomically deletes a custom spell and removes every matching active-deck entry,
 * checking and incrementing the active-deck revision in the same transaction.
 * Saved decks are never touched.
 */
export async function deleteCustomSpell(
  activeExpectedRevision: number,
  spellId: string,
  generation = INITIAL_COLLECTION_GENERATION,
): Promise<CustomSpellDeletion | null> {
  return writeCollection(generation, [db.customSpells, db.activeDeck], async (markChanged) => {
    const spell = await db.customSpells.get(spellId);
    if (!spell) return null;
    const active = (await db.activeDeck.get(ACTIVE_DECK_ID)) ?? createEmptyActiveDeck();
    if (active.revision !== activeExpectedRevision) {
      throw new DeckConflictError(activeExpectedRevision, active.revision);
    }
    const activeEntries: Array<{ index: number; entry: DeckEntry }> = [];
    active.entries.forEach((entry, index) => {
      if (entry.spellId === spellId) activeEntries.push({ index, entry });
    });
    const remaining = active.entries.filter((entry) => entry.spellId !== spellId);
    const next: ActiveDeckRecord = {
      ...active,
      entries: remaining,
      revision: active.revision + 1,
    };
    await db.customSpells.delete(spellId);
    await db.activeDeck.put(next);
    markChanged();
    return {
      spell,
      generation,
      spellId,
      activeEntries,
      activeRevisionAfter: next.revision,
      at: Date.now(),
    };
  });
}

/**
 * Session-only Undo: restores the deleted spell and its active entries at their
 * original positions. Refuses when the spell ID is reallocated or the active deck
 * revision no longer matches, preserving newer work.
 */
export async function restoreDeletedSpell(
  deletion: CustomSpellDeletion,
  activeExpectedRevision: number,
): Promise<ActiveDeckRecord> {
  return writeCollection(
    deletion.generation,
    [db.customSpells, db.activeDeck],
    async (markChanged) => {
      const existing = await db.customSpells.get(deletion.spellId);
      if (existing) {
        throw new AppError(
          message("error.undoIdInUse", { id: deletion.spellId }),
          `Cannot undo: the spell ID "${deletion.spellId}" is already in use.`,
        );
      }
      const active = (await db.activeDeck.get(ACTIVE_DECK_ID)) ?? createEmptyActiveDeck();
      if (active.revision !== activeExpectedRevision) {
        throw new DeckConflictError(activeExpectedRevision, active.revision);
      }
      await db.customSpells.put(deletion.spell);
      const entries = [...active.entries];
      for (const { index, entry } of deletion.activeEntries) {
        const bounded = Math.min(index, entries.length);
        entries.splice(bounded, 0, entry);
      }
      const next: ActiveDeckRecord = {
        ...active,
        entries: dedupeDeckEntries(entries),
        revision: active.revision + 1,
      };
      await db.activeDeck.put(next);
      markChanged();
      return next;
    },
  );
}
