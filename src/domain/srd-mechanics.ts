import { z } from "zod";

export const DAMAGE_TYPES = [
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
] as const;
export const ABILITY_SCORES = ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const;
export const abilityScoreSchema = z.enum(ABILITY_SCORES);

const localized = z.strictObject({ en: z.string().min(1), de: z.string().min(1) });
const displayText = z.string().min(1);
const increment = z.string().regex(/^\d+(?:d\d+)?$/);
const scaling = z.discriminatedUnion("by", [
  z.strictObject({ by: z.literal("slot"), above: z.int().min(1).max(8), increment }),
  z.strictObject({
    by: z.literal("character"),
    levels: z.array(z.int().positive()).min(1),
    increment,
  }),
]);
function mechanicsSchema<Text extends z.ZodType>(text: Text) {
  const eventBase = {
    amount: z.string().regex(/^(?:\d+d\d+|\d+)(?: \+ (?:MOD|\d+))?$/),
    condition: text.optional(),
    scaling: scaling.optional(),
  };
  return z
    .strictObject({
      attack: z.boolean().nullable(),
      save: z.boolean().nullable(),
      attackTypes: z
        .array(z.enum(["melee", "ranged"]))
        .min(1)
        .optional(),
      attackCondition: text.optional(),
      saves: z
        .array(
          z.strictObject({
            ability: abilityScoreSchema,
            dc: z.int().positive().optional(),
            condition: text.optional(),
            repeat: z.boolean().optional(),
          }),
        )
        .min(1)
        .optional(),
      events: z
        .array(
          z.discriminatedUnion("kind", [
            z.strictObject({
              ...eventBase,
              kind: z.literal("damage"),
              types: z.array(z.enum(DAMAGE_TYPES)).min(1),
              chooseType: z.boolean().optional(),
              outcome: z.enum(["halfOnSave", "noneOnSave", "halfOnMiss"]).optional(),
            }),
            z.strictObject({ ...eventBase, kind: z.literal("healing") }),
          ]),
        )
        .min(1)
        .optional(),
      effect: text.optional(),
      material: z
        .strictObject({
          cost: z.number().positive().optional(),
          minimum: z.boolean().optional(),
          consumed: z.boolean().optional(),
          item: text.optional(),
          detail: text.optional(),
        })
        .optional(),
      targetScaling: z
        .strictObject({ above: z.int().min(1).max(8), additional: z.int().positive() })
        .optional(),
      restriction: text.optional(),
    })
    .refine(
      (mechanics) =>
        (!(mechanics.attackTypes || mechanics.attackCondition) || mechanics.attack === true) &&
        (!mechanics.saves || mechanics.save === true) &&
        (!mechanics.material?.minimum || mechanics.material.cost !== undefined),
      "Mechanics details must agree with the reviewed flags and material cost.",
    );
}

export const reviewedSrdMechanicsSchema = mechanicsSchema(localized);
export const srdMechanicsSchema = mechanicsSchema(displayText);

function mechanicsLanguage(tag: string) {
  return tag.toLowerCase().split("-")[0] === "de" ? "de" : "en";
}

export function localizedSrdMechanicsSchema(tag: string) {
  const language = mechanicsLanguage(tag);
  return mechanicsSchema(localized.transform((text) => text[language]));
}

export type SrdMechanics = z.infer<typeof srdMechanicsSchema>;

export function cachedSrdMechanicsSchema(tag: string) {
  // Previously precached datasets can still carry bilingual text.
  const text = z.union([
    displayText,
    localized.transform((value) => value[mechanicsLanguage(tag)]),
  ]);
  return mechanicsSchema(text);
}
