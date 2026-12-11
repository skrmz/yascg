import { openTableFilters } from "./workspace-controls";
import { expect, test, type Locator, type Page } from "@playwright/test";

const a4 = [210, 297].map((mm) => (mm * 72) / 25.4);
const letter = [612, 792];

async function addCustomPrintSpell(page: Page, description: string[]) {
  const search = page.getByLabel("Search spells");
  await search.fill("Bless");
  await expect(
    page.getByRole("button", { name: "Add Bless to active deck", exact: true }),
  ).toBeVisible();
  const spell = {
    id: "long-table-test",
    source: "Custom",
    name: "Long table test spell",
    level: 1,
    school: "Evocation",
    castingTime: "1 Action",
    range: "60 feet",
    duration: "Instantaneous",
    concentration: false,
    ritual: false,
    classes: ["Wizard"],
    components: { verbal: true, somatic: true, material: false },
    description,
  };
  await page.getByRole("button", { name: "Custom spell import/export" }).click();
  const importer = page.getByRole("dialog", { name: "Import / export custom spells" });
  await importer.locator('input[type="file"]').setInputFiles({
    name: "spells.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ type: "custom-spells", spells: [spell] })),
  });
  await importer.getByRole("button", { name: "Commit import" }).click();
  await expect(importer.getByRole("status")).toContainText("Imported 1");
  await page.keyboard.press("Escape");

  await search.fill(spell.name);
  await expect(page.getByText("1 result", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Append all" }).click();
}

async function expectPrintedPages(page: Page, dialog: Locator, dimensions: number[]) {
  const previewSheets = dialog.locator(".table-print-sheet");
  const pageCount = await previewSheets.count();
  await dialog.getByRole("button", { name: "Print table" }).click();
  const printSheets = page.locator(".table-print-output .table-print-sheet");
  await expect(printSheets).toHaveCount(pageCount);
  expect(await printSheets.allTextContents()).toEqual(await previewSheets.allTextContents());
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  const mediaBoxes = [...pdf.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
  expect(mediaBoxes).toHaveLength(pageCount);
  for (const [, width, height] of mediaBoxes) {
    expect(Math.abs(Number(width) - dimensions[0])).toBeLessThan(2);
    expect(Math.abs(Number(height) - dimensions[1])).toBeLessThan(2);
  }
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await page.goto("/");
});

test("print continues long rows with repeated headers and fits all columns on each PDF page", async ({
  page,
}) => {
  const description = `Opening sentence. ${"Keep this entire text on its print pages. ".repeat(350)}Closing sentence.`;
  await addCustomPrintSpell(page, [description]);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  const columnDialog = page.getByRole("dialog", { name: "Columns" });
  const checkboxes = columnDialog.getByRole("checkbox");
  for (const box of await checkboxes.all()) await box.check();
  await page.keyboard.press("Escape");

  const row = page.getByRole("row").filter({ hasText: "Long table test spell" });
  await row.getByRole("button", { name: /Read full spell/ }).click();
  const reader = page.getByRole("dialog");
  await reader.getByRole("button", { name: "Mechanics summary" }).click();
  const detailsEffect = reader
    .locator(".deck-table-summary-details > div")
    .filter({ has: page.getByText("Effect", { exact: true }) });
  await expect(detailsEffect.locator("dd")).toHaveText("");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Print table" }).click();
  const dialog = page.getByRole("dialog", { name: "Table print preview" });
  await expect(dialog.getByLabel("Orientation")).toHaveValue("landscape");
  await dialog.getByLabel("Paper size").selectOption("A4");
  await dialog.getByLabel("Orientation").selectOption("portrait");
  const preview = dialog.locator(".table-print-preview");
  const sheets = preview.locator(".table-print-sheet");
  await expect(sheets.first()).toBeVisible();
  const pageCount = await sheets.count();
  expect(pageCount).toBeGreaterThan(1);
  await expect(sheets.first().getByRole("columnheader")).toHaveCount(14);
  const descriptionIndex = (
    await sheets.first().getByRole("columnheader").allTextContents()
  ).indexOf("Description");
  const effectIndex = (await sheets.first().getByRole("columnheader").allTextContents()).indexOf(
    "Effect",
  );
  expect(descriptionIndex).toBeGreaterThan(-1);
  expect(effectIndex).toBeGreaterThan(-1);
  let fragments = "";
  for (const sheet of await sheets.all()) {
    await expect(sheet.getByRole("columnheader", { name: "Description" })).toBeVisible();
    await expect(sheet.locator("tbody tr > *").nth(effectIndex)).toHaveText("");
    fragments += await sheet.locator("tbody tr > *").nth(descriptionIndex).textContent();
    const metrics = await sheet.evaluate((element) => {
      const table = element.querySelector("table")!;
      const rect = table.getBoundingClientRect();
      const sheetRect = element.getBoundingClientRect();
      const cells = Array.from(table.querySelectorAll<HTMLElement>(".table-print-cell-text"));
      return {
        fontPt: (Number.parseFloat(getComputedStyle(element).fontSize) * 72) / 96,
        fitsWidth:
          rect.right <= sheetRect.right &&
          cells.every((cell) => cell.scrollWidth <= cell.clientWidth + 1),
        fitsHeight: rect.bottom <= sheetRect.bottom,
      };
    });
    expect(metrics).toMatchObject({ fitsWidth: true, fitsHeight: true });
    expect(metrics.fontPt).toBeGreaterThanOrEqual(6);
  }
  expect(fragments).toBe(description);
  await expect(sheets.nth(1).getByRole("rowheader")).toContainText("Continued");

  await expectPrintedPages(page, dialog, a4);
});

test("short headings free width and the legend fits under the table across paper sizes", async ({
  page,
}) => {
  await page.getByLabel("Search spells").fill("Bless");
  await page.getByRole("button", { name: "Add Bless to active deck", exact: true }).click();
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.getByRole("button", { name: "Print table" }).click();
  const dialog = page.getByRole("dialog", { name: "Table print preview" });
  const sheets = dialog.locator(".table-print-sheet");
  const concentration = sheets.getByRole("columnheader", { name: "Concentration" });
  const spellName = sheets.getByRole("columnheader", { name: "Spell name" });
  await expect(concentration).toBeVisible();
  const fullConcentration = (await concentration.boundingBox())!.width;
  const fullSpellName = (await spellName.boundingBox())!.width;
  await expect(sheets.locator(".table-print-legend")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openTableFilters(page);
  await page.getByRole("checkbox", { name: "Abbreviate column headers" }).check();
  await expect(page.getByRole("checkbox", { name: "Use abbreviations" })).not.toBeChecked();
  const table = page.getByRole("table", { name: "Active deck table" });
  await expect(table.getByRole("columnheader", { name: "Spell name" })).toHaveText("Spell");
  await expect(table.getByRole("columnheader", { name: "Components" })).toHaveText("Comp.");
  await page.getByRole("button", { name: "Print table" }).click();
  await expect(concentration).toHaveText("Conc.");
  await expect(spellName).toHaveText("Spell");
  await expect(sheets.getByRole("columnheader", { name: "Components" })).toHaveText("Comp.");
  expect((await concentration.boundingBox())!.width).toBeLessThan(fullConcentration);
  expect((await spellName.boundingBox())!.width).toBeGreaterThan(fullSpellName);
  const legend = sheets.locator("table + .table-print-legend");
  for (const [paper, size] of [
    ["letter", letter],
    ["A4", a4],
  ] as const) {
    for (const orientation of ["portrait", "landscape"]) {
      await dialog.getByLabel("Paper size").selectOption(paper);
      await dialog.getByLabel("Orientation").selectOption(orientation);
      await expect(sheets).toHaveCount(1);
      await expect(legend.getByRole("term")).toHaveText([
        "Spell",
        "Comp.",
        "CT",
        "rng.",
        "dur.",
        "Conc.",
      ]);
      await expect(legend.getByRole("definition")).toHaveText([
        "Spell name",
        "Components",
        "Casting time",
        "Range",
        "Duration",
        "Concentration",
      ]);
      await expectPrintedPages(
        page,
        dialog,
        orientation === "portrait" ? size : [...size].reverse(),
      );
    }
  }
});

test("prints one legend-only sheet when an intact final row fills the table page", async ({
  page,
}) => {
  // These paragraphs produce 69 lines at 9 pt, leaving less than one legend line on A4.
  const paragraphs = Array.from({ length: 35 }, (_, index) => `Paragraph ${index + 1}.`);
  await addCustomPrintSpell(page, paragraphs);
  await page.getByRole("button", { name: "Table", exact: true }).click();
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  const columns = page.getByRole("dialog", { name: "Columns" });
  await columns.getByRole("checkbox", { name: "Components" }).uncheck();
  await columns.getByRole("checkbox", { name: "Description" }).check();
  await page.keyboard.press("Escape");
  await openTableFilters(page);
  await page.getByRole("checkbox", { name: "Abbreviate column headers" }).check();

  await page.getByRole("button", { name: "Print table" }).click();
  const dialog = page.getByRole("dialog", { name: "Table print preview" });
  await dialog.getByLabel("Paper size").selectOption("A4");
  await dialog.getByLabel("Orientation").selectOption("portrait");
  const sheets = dialog.locator(".table-print-sheet");
  await expect(sheets).toHaveCount(2);
  const description = sheets.first().locator('tbody [data-column="description"]');
  expect(await description.textContent()).toBe(paragraphs.join("\n\n"));
  await expect(sheets.first().getByRole("rowheader")).toHaveText("Long table test spell");
  await expect(sheets.last().getByRole("table")).toHaveCount(0);
  await expect(sheets.last().getByRole("term")).toHaveText([
    "Spell",
    "CT",
    "rng.",
    "dur.",
    "Conc.",
  ]);
  await expectPrintedPages(page, dialog, a4);
});
