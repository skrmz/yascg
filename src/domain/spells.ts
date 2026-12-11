import { z } from "zod";
import {
  ABILITY_SCORES,
  DAMAGE_TYPES,
  abilityScoreSchema,
  cachedSrdMechanicsSchema,
  srdMechanicsSchema,
  type SrdMechanics,
} from "./srd-mechanics.ts";

export { ABILITY_SCORES, DAMAGE_TYPES, abilityScoreSchema };

export const SPELL_SCHOOLS = [
  "Abjuration",
  "Conjuration",
  "Divination",
  "Enchantment",
  "Evocation",
  "Illusion",
  "Necromancy",
  "Transmutation",
] as const;

export const CORE_CLASSES = [
  "Barbarian",
  "Bard",
  "Cleric",
  "Druid",
  "Fighter",
  "Monk",
  "Paladin",
  "Ranger",
  "Rogue",
  "Sorcerer",
  "Warlock",
  "Wizard",
] as const;

export const SPELL_SOURCES = ["SRD-5.2.1", "Custom"] as const;

export const CARD_FIT_MODES = ["auto", "auto-shrink"] as const;

export type SpellSchool = (typeof SPELL_SCHOOLS)[number];
export type CoreClass = (typeof CORE_CLASSES)[number];
export type DamageType = (typeof DAMAGE_TYPES)[number];
export type CharacterClass = CoreClass | (string & {});
export type AbilityScore = (typeof ABILITY_SCORES)[number];
export type SpellSource = (typeof SPELL_SOURCES)[number];
export type CardFitMode = (typeof CARD_FIT_MODES)[number];

export const SPELL_COMPONENT_KEYS = ["verbal", "somatic", "material"] as const;

export type SpellComponentKey = (typeof SPELL_COMPONENT_KEYS)[number];

export interface SpellComponents {
  verbal: boolean;
  verbalDescription?: string;
  somatic: boolean;
  somaticDescription?: string;
  material: boolean;
  materialDescription?: string;
  materialCost?: string;
  materialConsumed?: boolean;
  componentsDisplayOverride?: string;
}

export interface Spell {
  id: string;
  name: string;
  level: number;
  school: SpellSchool;
  castingTime: string;
  range: string;
  components: SpellComponents;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  classes: CharacterClass[];
  subclasses?: string[];
  savingThrow?: AbilityScore;
  damageTypes?: string[];
  description: string[];
  higherLevels?: string[];
  source: SpellSource;
  sourceLabel?: string;
  updatedAt?: number;
  /**
   * Transient, non-persisted marker set by the SRD override merge. It is
   * intentionally excluded from `spellSchema`, so it is never stored, imported,
   * or exported.
   */
  overridden?: boolean;
  mechanics?: SrdMechanics;
}

export const LIMITS = {
  NAME_MAX: 120,
  /**
   * Single limit for casting time / range / duration in both bundled data and
   * custom-spell authoring. Official SRD 5.2.1 rules text such as Counterspell's
   * reaction trigger exceeds 120 characters, so the schema and the form share
   * this ceiling and bundled data is never truncated.
   */
  FREETEXT_MAX: 500,
  CLASS_NAME_MAX: 80,
  DESCRIPTION_ITEM_MAX: 20_000,
  DESCRIPTION_TOTAL_MAX: 50_000,
  META_MAX: 500,
  IMPORT_BYTES_MAX: 5 * 1024 * 1024,
  DECK_ENTRIES_MAX: 2_000,
  CONTINUATION_CARDS_MAX: 100,
} as const;

export const spellSchoolSchema = z.enum(SPELL_SCHOOLS);
export const coreClassSchema = z.enum(CORE_CLASSES);
export const spellSourceSchema = z.enum(SPELL_SOURCES);
// "multi-card" is a retired alias accepted only at deck-entry validation boundaries and never emitted.
export const cardFitModeSchema = z
  .enum([...CARD_FIT_MODES, "multi-card"] as const)
  .transform((value): CardFitMode => (value === "multi-card" ? "auto" : value));

const trimmedNonEmpty = (max: number) => z.string().trim().min(1).max(max);

const optionalMeta = z.string().trim().max(LIMITS.META_MAX).optional();

export const spellComponentsSchema = z.object({
  verbal: z.boolean(),
  verbalDescription: optionalMeta,
  somatic: z.boolean(),
  somaticDescription: optionalMeta,
  material: z.boolean(),
  materialDescription: optionalMeta,
  materialCost: optionalMeta,
  materialConsumed: z.boolean().optional(),
  componentsDisplayOverride: optionalMeta,
});

export const spellIdSchema = trimmedNonEmpty(LIMITS.NAME_MAX);

/**
 * Locale-scoped SRD component-text override. Identity is the `[spellId+locale]`
 * compound key; only the V/S descriptions are overridable.
 */
export const srdSpellOverrideSchema = z.object({
  spellId: trimmedNonEmpty(LIMITS.NAME_MAX),
  locale: z.string().trim().min(2).max(35),
  verbalDescription: optionalMeta,
  somaticDescription: optionalMeta,
  updatedAt: z.number().int().nonnegative(),
});

export type SrdSpellOverride = z.infer<typeof srdSpellOverrideSchema>;

const baseSpellSchema = z.object({
  id: spellIdSchema,
  name: trimmedNonEmpty(LIMITS.NAME_MAX),
  level: z.number().int().min(0).max(9),
  school: spellSchoolSchema,
  castingTime: trimmedNonEmpty(LIMITS.FREETEXT_MAX),
  range: trimmedNonEmpty(LIMITS.FREETEXT_MAX),
  components: spellComponentsSchema,
  duration: trimmedNonEmpty(LIMITS.FREETEXT_MAX),
  concentration: z.boolean(),
  ritual: z.boolean(),
  classes: z.array(coreClassSchema).refine((values) => new Set(values).size === values.length, {
    message: "class names must be unique",
  }),
  /**
   * Canonical `"<ClassName>: <SubclassName>"` identifiers for SRD data. The
   * runtime schema intentionally only enforces non-empty unique strings so that
   * custom spells and imports stay tolerant; the raw SRD adapter enforces the
   * `"<CORE_CLASS>: <Sub>"` prefix rule.
   */
  subclasses: z
    .array(trimmedNonEmpty(LIMITS.META_MAX))
    .refine((values) => new Set(values).size === values.length, {
      message: "subclass identifiers must be unique",
    })
    .optional(),
  savingThrow: abilityScoreSchema.optional(),
  damageTypes: z.array(trimmedNonEmpty(LIMITS.META_MAX)).optional(),
  description: z.array(z.string().max(LIMITS.DESCRIPTION_ITEM_MAX)).min(1),
  higherLevels: z.array(z.string().max(LIMITS.DESCRIPTION_ITEM_MAX)).optional(),
  source: spellSourceSchema,
  sourceLabel: optionalMeta,
  updatedAt: z.number().int().nonnegative().optional(),
  mechanics: srdMechanicsSchema.optional(),
});

const descriptionLimit = {
  message: `combined description and higher-level text must be at most ${LIMITS.DESCRIPTION_TOTAL_MAX} characters`,
  path: ["description"],
};
const hasValidDescriptionLength = (spell: Pick<Spell, "description" | "higherLevels">) =>
  combinedDescriptionLength(spell.description, spell.higherLevels) <= LIMITS.DESCRIPTION_TOTAL_MAX;

export const spellSchema = baseSpellSchema.refine(hasValidDescriptionLength, descriptionLimit);

export function cachedBundledSrdSpellSchema(tag: string) {
  return baseSpellSchema
    .extend({ mechanics: cachedSrdMechanicsSchema(tag).optional() })
    .refine(hasValidDescriptionLength, descriptionLimit);
}

export function combinedDescriptionLength(
  description: readonly string[],
  higherLevels?: readonly string[],
): number {
  let total = 0;
  for (const part of description) total += part.length;
  if (higherLevels) for (const part of higherLevels) total += part.length;
  return total;
}

export function isCustomSpell(spell: Pick<Spell, "source">): boolean {
  return spell.source === "Custom";
}

/** Narrows an arbitrary string (e.g. legacy custom-spell data) to a core class. */
export function isCoreClass(value: string): value is CoreClass {
  return (CORE_CLASSES as readonly string[]).includes(value);
}
