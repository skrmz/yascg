import { z } from "zod";
import {
  cardFitModeSchema,
  spellSchema,
  type CardFitMode,
  type Spell,
  type SpellSource,
} from "./spells.ts";
import { componentNotesSchema } from "./component-notes.ts";
import { deckReferenceSchema, type DeckEntry } from "./deck.ts";

export const CUSTOM_SPELLS_TYPE = "custom-spells" as const;
export const DECK_TYPE = "deck" as const;

export const customSpellExportPayloadSchema = z.strictObject({
  type: z.literal(CUSTOM_SPELLS_TYPE),
  spells: z.array(spellSchema),
});

/**
 * Accept old override arrays so the import review can report skipped records.
 */
export const customSpellImportPayloadSchema = customSpellExportPayloadSchema.extend({
  srdSpellOverrides: z.array(z.unknown()).optional(),
});

export const deckExportEntrySchema = z.object({
  spellId: z.string().trim().min(1),
  fitMode: cardFitModeSchema,
  reference: deckReferenceSchema,
  componentNotes: componentNotesSchema,
});

export const deckExportPayloadSchema = z.strictObject({
  type: z.literal(DECK_TYPE),
  name: z.string().max(120),
  exportedAt: z.number().int().nonnegative(),
  entries: z.array(deckExportEntrySchema),
});

export interface CustomSpellExportPayload {
  type: typeof CUSTOM_SPELLS_TYPE;
  spells: Spell[];
}

export interface DeckExportEntry {
  spellId: string;
  fitMode: CardFitMode;
  reference: { source: SpellSource; name: string };
  componentNotes?: DeckEntry["componentNotes"];
}

export interface DeckExportPayload {
  type: typeof DECK_TYPE;
  name: string;
  exportedAt: number;
  entries: DeckExportEntry[];
}

export function readType(value: unknown): string | null {
  if (value && typeof value === "object" && "type" in value) {
    const type = (value as { type?: unknown }).type;
    return typeof type === "string" ? type : null;
  }
  return null;
}

export function deckEntryToExport(entry: DeckEntry): DeckExportEntry {
  return {
    spellId: entry.spellId,
    fitMode: entry.fitMode,
    reference: { source: entry.reference.source, name: entry.reference.name },
    ...(entry.componentNotes ? { componentNotes: entry.componentNotes } : {}),
  };
}
