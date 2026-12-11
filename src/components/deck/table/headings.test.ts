import { afterEach, expect, it, vi } from "vite-plus/test";
import * as abbreviations from "@/locales/abbreviations.ts";
import { deckTableEn, deckTableDe } from "@/locales/deck-table.ts";
import { resolveTableHeadings } from "./headings.ts";

afterEach(() => vi.restoreAllMocks());

it.each([
  ["en", deckTableEn, ["Spell", "Comp.", "CT", "rng.", "Atk. / SAVE", "dur.", "Conc.", "RIT"]],
  ["de", deckTableDe, ["Zauber", "Komp.", "ZA", "RWt", "Ang. / RW", "WD", "Konz.", "RIT"]],
] as const)(
  "resolves shorter catalog labels for the selected %s columns",
  (locale, table, shorts) => {
    const resolved = resolveTableHeadings(
      Object.entries(table.column).map(([id, label]) => ({ id, label })),
      locale,
    );
    expect(resolved.filter(({ short }) => short).map(({ id, short }) => [id, short])).toEqual(
      [
        "name",
        "components",
        "castingTime",
        "range",
        "attackSave",
        "duration",
        "concentration",
        "ritual",
      ].map((id, index) => [id, shorts[index]]),
    );
    expect(resolved.find(({ id }) => id === "level")).toEqual({
      id: "level",
      label: table.column.level,
    });
  },
);

it("normalizes heading matches and preserves ambiguous, unmatched and same-length labels", () => {
  vi.spyOn(abbreviations, "abbreviationCatalog").mockReturnValue([
    { id: "range", full: "Länge", short: "L.", forms: [] },
    { id: "castingTime", full: "Zeit", short: "Z.", forms: [] },
    { id: "duration", full: "zeit", short: "ZT", forms: [] },
    { id: "ritual", full: "Test", short: "TEST", forms: [] },
  ]);
  const columns = ["LA\u0308NGE", "ZEIT", "Test", "Grad"].map((label) => ({ id: label, label }));
  expect(resolveTableHeadings(columns, "de")).toEqual([
    { ...columns[0], short: "L." },
    ...columns.slice(1),
  ]);
});
