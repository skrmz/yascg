import type { TFunction } from "i18next";
import type { Spell } from "@/domain/spells.ts";
import type { SrdMechanics } from "@/domain/srd-mechanics.ts";
import { materialDetailText } from "@/cards/format.ts";
import { abbreviationShort } from "@/locales/abbreviations.ts";
import { abbreviateTableText, tableSaveLabel } from "./abbreviations.ts";

export const SUMMARY_COLUMNS = ["attackSave", "effect"] as const;
export type SummaryColumn = (typeof SUMMARY_COLUMNS)[number];

export function isSummaryColumn(column: string): column is SummaryColumn {
  return SUMMARY_COLUMNS.some((summary) => summary === column);
}

function scalingText(
  scaling: NonNullable<SrdMechanics["events"]>[number]["scaling"],
  t: TFunction,
) {
  if (!scaling) return "";
  return scaling.by === "slot"
    ? t("deckTable.summary.slot", { increment: scaling.increment, level: scaling.above })
    : t("deckTable.summary.character", {
        increment: scaling.increment,
        levels: scaling.levels.join("/"),
      });
}

export function reviewedMaterialText(spell: Spell, t: TFunction): string | null {
  const base = materialDetailText(spell, t);
  if (!spell.components.material) return base;
  const material = spell.mechanics?.material;
  const fallback =
    material && !spell.components.materialDescription
      ? [
          material.item,
          material.cost &&
            t("deckTable.summary.cost", {
              cost: material.cost,
              minimum: material.minimum ? "+" : "",
            }),
          material.consumed &&
            !spell.components.materialConsumed &&
            t("spell.metadata.materialConsumed"),
        ]
          .filter(Boolean)
          .join(" ")
      : "";
  return [base, fallback, material?.detail].filter(Boolean).join(" · ") || null;
}

export function summaryText(
  spell: Spell | null,
  column: SummaryColumn,
  t: TFunction,
  detailed = false,
  table?: { abbreviated: boolean; proseLanguage?: string },
): string {
  if (!spell) return column === "effect" ? "" : "?";
  const mechanics = spell.mechanics;
  const saveLabel = (ability: NonNullable<Spell["savingThrow"]>) =>
    table
      ? tableSaveLabel(ability, table.abbreviated, t)
      : t("deckTable.summary.save", { ability: t(`deckTable.summary.ability.${ability}`) });
  if (column === "attackSave") {
    const attack = mechanics?.attack;
    const customSave = !mechanics && spell.source === "Custom" ? spell.savingThrow : undefined;
    const save = mechanics ? mechanics.save : customSave ? true : null;
    const parts: string[] = [];
    if (attack === true) {
      const shortAttack = table?.abbreviated ? abbreviationShort("spellAttack", t) : null;
      const label =
        mechanics?.attackTypes
          ?.map((type) =>
            shortAttack
              ? t(`deckTable.summary.${type}Short`, { attack: shortAttack })
              : t(`deckTable.summary.${type}`),
          )
          .join(" / ") ??
        shortAttack ??
        t("deckTable.summary.attack");
      parts.push([label, detailed && mechanics?.attackCondition].filter(Boolean).join(" · "));
    } else if (attack == null) {
      parts.push("?");
    }
    if (save === true) {
      const saves = mechanics?.saves?.map(({ ability, dc, repeat, condition }) => {
        return [
          saveLabel(ability),
          dc && t("deckTable.summary.dc", { dc }),
          detailed && repeat && t("deckTable.summary.repeat"),
          detailed && condition,
        ]
          .filter(Boolean)
          .join(" · ");
      });
      parts.push(
        saves
          ? [...new Set(saves)].join(detailed ? "\n" : " / ")
          : customSave
            ? saveLabel(customSave)
            : t("deckTable.summary.save", { ability: "?" }),
      );
    } else if (save === null && attack != null) {
      parts.push("?");
    }
    return parts.join(" / ") || "—";
  }
  const prose = (value: string | undefined) =>
    table?.abbreviated && value ? abbreviateTableText("effect", value, table.proseLanguage) : value;
  const events = mechanics?.events?.map((event) => {
    const amount = event.amount.replace(
      "MOD",
      table?.abbreviated
        ? abbreviationShort("spellCastingModifier", t)
        : t("deckTable.summary.modifier"),
    );
    const value =
      event.kind === "healing"
        ? t("deckTable.summary.healing", { amount })
        : t(table?.abbreviated ? "deckTable.summary.damageShort" : "deckTable.summary.damage", {
            amount,
            damage: abbreviationShort("damage", t),
            types: event.types
              .map((type) => t(`damageType.${type}`))
              .join(event.chooseType ? t("deckTable.summary.or") : " + "),
          });
    return [
      value,
      event.kind === "damage" && event.outcome && t(`deckTable.summary.${event.outcome}`),
      (detailed || event.scaling) && prose(event.condition),
      scalingText(event.scaling, t),
    ]
      .filter(Boolean)
      .join(" · ");
  });
  const effect = prose(mechanics?.effect);
  const visibleEvents = events?.filter(
    (_, index) => detailed || (!effect && index === 0) || mechanics?.events?.[index].scaling,
  );
  const targets = mechanics?.targetScaling;
  return [
    effect,
    ...(visibleEvents ?? []),
    targets && t("deckTable.summary.targets", { count: targets.additional, level: targets.above }),
    prose(mechanics?.restriction),
  ]
    .filter(Boolean)
    .join(detailed ? "\n" : " · ");
}
