import { abbreviationCatalog } from "@/locales/abbreviations.ts";
import type { TablePrintColumn } from "./table-print-layout.ts";

export function resolveTablePrintHeadings(
  columns: readonly TablePrintColumn[],
  locale: string | undefined,
): TablePrintColumn[] {
  const catalog = locale ? abbreviationCatalog(locale) : null;
  const normalize = (label: string) => label.normalize("NFC").toLocaleLowerCase(locale);
  return columns.map((column) => {
    const label = normalize(column.label);
    const matches = catalog?.filter(({ full }) => normalize(full) === label);
    if (matches?.length !== 1) return column;
    const { short } = matches[0];
    return short.normalize("NFC").length < label.length ? { ...column, short } : column;
  });
}
