import type { TFunction } from "i18next";
import type { Spell } from "@/domain/spells.ts";
import type { SrdMechanics } from "@/domain/srd-mechanics.ts";

export const SUMMARY_COLUMNS = ["attackSave", "effect", "notes"] as const;
export type SummaryColumn = (typeof SUMMARY_COLUMNS)[number];

export function isSummaryColumn(column: string): column is SummaryColumn {
  return SUMMARY_COLUMNS.some((summary) => summary === column);
}

export function tableCastingTime(value: string): string {
  const units: Readonly<Record<string, string>> = {
    minute: "min",
    minutes: "min",
    minuten: "min",
    hour: "hr",
    hours: "hr",
    stunde: "Std.",
    stunden: "Std.",
  };
  const interval = /^(\d+) (minutes?|minuten|hours?|stunden?)$/i.exec(value);
  const unit = interval && units[interval[2].toLowerCase()];
  if (interval && unit) return `${interval[1]} ${unit}`;
  switch (value.toLowerCase().replace(/^1 /, "")) {
    case "action":
      return "Act.";
    case "bonus action":
      return "Bonus act.";
    case "reaction":
      return "React.";
    case "aktion":
      return "Akt.";
    case "bonusaktion":
      return "Bonusakt.";
    case "reaktion":
      return "Reakt.";
    default:
      return value;
  }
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

export function summaryText(
  spell: Spell | null,
  column: SummaryColumn,
  t: TFunction,
  detailed = false,
): string {
  if (!spell) return column === "effect" ? "" : "?";
  const mechanics = spell.mechanics;
  if (column === "attackSave") {
    const attack = mechanics?.attack;
    const save = mechanics?.save ?? (spell.source === "Custom" && spell.savingThrow ? true : null);
    const parts: string[] = [];
    if (attack === true) {
      const label =
        mechanics?.attackTypes?.map((type) => t(`deckTable.summary.${type}`)).join(" / ") ??
        t("deckTable.summary.attack");
      parts.push([label, detailed && mechanics?.attackCondition].filter(Boolean).join(" · "));
    } else if (attack == null) {
      parts.push("?");
    }
    if (save === true) {
      const saves = mechanics?.saves?.map(({ ability, dc, repeat, condition }) => {
        const label = t(`deckTable.summary.ability.${ability}`);
        return [
          t("deckTable.summary.save", { ability: label }),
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
          : spell.source === "Custom" && spell.savingThrow
            ? t("deckTable.summary.save", {
                ability: t(`deckTable.summary.ability.${spell.savingThrow}`),
              })
            : t("deckTable.summary.save", { ability: "?" }),
      );
    } else if (save === null && attack != null) {
      parts.push("?");
    }
    return parts.join(" / ") || "—";
  }
  if (column === "effect") {
    const events = mechanics?.events?.map((event) => {
      const amount = event.amount.replace("MOD", t("deckTable.summary.modifier"));
      const value =
        event.kind === "healing"
          ? t("deckTable.summary.healing", { amount })
          : t("deckTable.summary.damage", {
              amount,
              types: event.types
                .map((type) => t(`damageType.${type}`))
                .join(event.chooseType ? t("deckTable.summary.or") : " + "),
            });
      return [
        value,
        event.kind === "damage" && event.outcome && t(`deckTable.summary.${event.outcome}`),
        detailed && event.condition,
        detailed && scalingText(event.scaling, t),
      ]
        .filter(Boolean)
        .join(" · ");
    });
    const effect = mechanics?.effect;
    return (
      (detailed ? [effect, ...(events ?? [])].filter(Boolean).join("\n") : effect || events?.[0]) ||
      ""
    );
  }
  const material = mechanics?.material;
  const targets = mechanics?.targetScaling;
  const scaling = new Set(
    mechanics?.events?.map((event) => scalingText(event.scaling, t)).filter(Boolean),
  );
  return (
    [
      spell.concentration && t("deckTable.column.concentration"),
      !/^(?:instantaneous|unmittelbar)$/i.test(spell.duration) && spell.duration,
      spell.ritual && t("deckTable.column.ritual"),
      [
        spell.components.verbal && "V",
        spell.components.somatic && "S",
        spell.components.material && "M",
      ]
        .filter(Boolean)
        .join("/"),
      material?.cost &&
        [
          material.item,
          t("deckTable.summary.cost", {
            cost: material.cost,
            minimum: material.minimum ? "+" : "",
          }),
        ]
          .filter(Boolean)
          .join(" "),
      spell.source === "Custom" && spell.components.materialCost,
      (material?.consumed ?? spell.components.materialConsumed) && t("deckTable.summary.consumed"),
      ...scaling,
      targets &&
        t("deckTable.summary.targets", { count: targets.additional, level: targets.above }),
      mechanics?.restriction,
    ]
      .filter(Boolean)
      .join(" · ") || "—"
  );
}
