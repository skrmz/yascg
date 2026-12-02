import type { PaperSize } from "@/print/PrintSheet.tsx";
import {
  tablePaperDimensions,
  type TablePrintColumn,
  type TablePrintLayout,
  type TablePrintOrientation,
} from "@/print/table-print-layout.ts";

export function TablePrintPages({
  columns,
  layout,
  paper,
  orientation,
  pageLabel,
  legendLabel,
}: {
  columns: readonly TablePrintColumn[];
  layout: TablePrintLayout;
  paper: PaperSize;
  orientation: TablePrintOrientation;
  pageLabel: (index: number) => string;
  legendLabel: string;
}) {
  const [widthMm, heightMm] = tablePaperDimensions(paper, orientation);
  const widthTotal = layout.widths.reduce((sum, width) => sum + width, 0);
  return layout.pages.map((rows, index) => (
    <section
      className="table-print-sheet"
      aria-label={pageLabel(index + 1)}
      style={{ width: `${widthMm}mm`, height: `${heightMm}mm`, fontSize: `${layout.fontPt}pt` }}
      key={index}
    >
      {rows.length > 0 && (
        <table>
          <colgroup>
            {columns.map(({ id }, columnIndex) => (
              <col
                key={id}
                style={{ width: `${(layout.widths[columnIndex] / widthTotal) * 100}%` }}
              />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map(({ id, label, short }) => (
                <th key={id} scope="col" data-column={id} aria-label={short ? label : undefined}>
                  <div className="table-print-cell-text">{short ?? label}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, cells }) => (
              <tr key={key}>
                {columns.map(({ id }, columnIndex) => {
                  const content = <div className="table-print-cell-text">{cells[columnIndex]}</div>;
                  return id === "name" ? (
                    <th key={id} scope="row" data-column={id}>
                      {content}
                    </th>
                  ) : (
                    <td key={id} data-column={id}>
                      {content}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {layout.legend?.pageIndex === index && (
        <dl className="table-print-legend" aria-label={legendLabel}>
          {layout.legend.entries.map(({ short, label }) => (
            <div key={label}>
              <dt>{short}</dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  ));
}
