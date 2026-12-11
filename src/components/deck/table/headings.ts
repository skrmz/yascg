import { abbreviationCatalog } from "@/locales/abbreviations.ts";

export interface TableHeading<Id extends string = string> {
  id: Id;
  label: string;
  short?: string;
}

export function resolveTableHeadings<Id extends string>(
  columns: readonly TableHeading<Id>[],
  locale: string | undefined,
): TableHeading<Id>[] {
  const catalog = locale ? abbreviationCatalog(locale) : null;
  if (!catalog) return [...columns];

  const attack = catalog.find(({ id }) => id === "attack");
  const save = catalog.find(({ id }) => id === "savingThrow");
  const normalize = (label: string) => label.normalize("NFC").toLocaleLowerCase(locale);
  return columns.map((column) => {
    const label = normalize(column.label);
    const matches = catalog.filter(({ full }) => normalize(full) === label);
    const short =
      column.id === "attackSave" && attack && save
        ? `${attack.short} / ${save.short}`
        : matches.length === 1
          ? matches[0].short
          : undefined;
    return short && short.normalize("NFC").length < label.length ? { ...column, short } : column;
  });
}
