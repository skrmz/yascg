import type { AbilityScore } from "@/domain/spells.ts";
import {
  abbreviationFull,
  abbreviationShort,
  type AbbreviationId,
  type SharedAbbreviationId,
} from "@/locales/abbreviations.ts";
import { transformAbbreviationText } from "@/locales/abbreviation-transform.ts";
import type { TFunction } from "i18next";

const SAVES = {
  STR: "strengthSavingThrow",
  DEX: "dexteritySavingThrow",
  CON: "constitutionSavingThrow",
  INT: "intelligenceSavingThrow",
  WIS: "wisdomSavingThrow",
  CHA: "charismaSavingThrow",
} as const satisfies Record<AbilityScore, SharedAbbreviationId>;

const CASTING = new Set<AbbreviationId>([
  "action",
  "bonusAction",
  "reaction",
  "minute",
  "minutes",
  "hour",
  "hours",
  "day",
  "days",
]);
const RANGE = new Set<AbbreviationId>([
  "touch",
  "foot",
  "feet",
  "meter",
  "meters",
  "radius",
  "diameter",
  "sphere",
  "cylinder",
  "emanation",
]);
const EFFECT = new Set<AbbreviationId>([
  "damage",
  "damageResistance",
  "damageImmunity",
  "hitPoints",
  "armorClass",
  "shortRest",
  "longRest",
  ...RANGE,
]);

export function tableSaveLabel(ability: AbilityScore, abbreviated: boolean, t: TFunction): string {
  const lookup = abbreviated ? abbreviationShort : abbreviationFull;
  return lookup(SAVES[ability], t);
}

function abbreviate(
  text: string,
  language: string | undefined,
  allowedIds: ReadonlySet<AbbreviationId>,
) {
  const transform = (locale: string) =>
    transformAbbreviationText(text, { locale, mode: "plain", allowedIds }).text;
  if (language) return transform(language.toLowerCase().split("-")[0]);

  const english = transform("en");
  const german = transform("de");
  if (english === german || german === text) return english;
  return english === text ? german : text;
}

export function abbreviateTableText(
  column: "castingTime" | "range" | "effect",
  value: string,
  language: string | undefined,
): string {
  if (column === "castingTime") {
    const start =
      /^\s*(?:\d+(?:[.,]\d+)?\s+)?(?:bonus action|bonusaktion|action|aktion|reaction|reaktion|minutes?|minuten?|hours?|stunden?|days?|tage?)(?=$|[\s,;:.(^])/iu.exec(
        value,
      )?.[0];
    return start ? abbreviate(start, language, CASTING) + value.slice(start.length) : value;
  }
  return abbreviate(value, language, column === "range" ? RANGE : EFFECT);
}
