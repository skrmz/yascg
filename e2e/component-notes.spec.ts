import { expect, test, type Page } from "@playwright/test";
import { openSpellAction } from "./workspace-controls";

const deck = (page: Page) => page.locator("#deck-panel");
const preview = (page: Page) => page.locator(".card-preview-page");

async function addFireball(page: Page) {
  await page.getByLabel("Search spells").fill("Fireball");
  await page.getByRole("button", { name: "Add Fireball to active deck", exact: true }).click();
}

async function selectDeckSpell(page: Page, name = /Show Fireball in Preview/) {
  await deck(page).getByRole("button", { name }).click();
}

async function openNotes(page: Page, action = "Edit component notes") {
  await openSpellAction(page, action);
  return page.getByRole("dialog", { name: action });
}

async function writeNote(page: Page, note: string) {
  const editor = await openNotes(page);
  await editor.getByLabel("Verbal description").fill(note);
  await editor.getByRole("button", { name: "Save spell" }).click();
  await expect(editor).toHaveCount(0);
}

async function saveAs(page: Page, name: string) {
  await deck(page).getByRole("button", { name: "Save as…" }).click();
  const dialog = page.getByRole("dialog", { name: "Save deck as" });
  await dialog.getByLabel("Active deck name").fill(name);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(deck(page).getByText("Saved", { exact: true })).toBeVisible();
}

async function openDeck(page: Page, name: string) {
  await deck(page).getByRole("button", { name: "Open…" }).click();
  await page
    .getByRole("dialog", { name: "Open deck" })
    .getByRole("button", { name: `Open ${name}`, exact: true })
    .click();
  await expect(deck(page).getByLabel("Active deck name")).toHaveValue(name);
}

async function switchLanguage(page: Page, option: RegExp) {
  await page.getByRole("button", { name: /Spell data language|Sprache der Zauber/ }).click();
  await page.getByRole("listbox").getByRole("option", { name: option }).click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await page.goto("/");
});

test("keeps Fireball notes scoped to the saved deck and selected language", async ({ page }) => {
  await addFireball(page);
  await selectDeckSpell(page);
  await writeNote(page, "First deck words");
  await expect(
    preview(page)
      .getByText(/First deck words/)
      .first(),
  ).toBeVisible();
  await saveAs(page, "First deck");

  await deck(page).getByRole("button", { name: "Deck actions" }).click();
  await page.getByRole("menuitem", { name: "Start new deck" }).click();
  await expect(deck(page).getByText("New deck", { exact: true })).toBeVisible();
  await addFireball(page);
  await selectDeckSpell(page);
  let editor = await openNotes(page);
  await expect(editor.getByLabel("Verbal description")).toHaveValue("");
  await editor.getByRole("button", { name: "Cancel" }).click();
  await writeNote(page, "Second deck words");
  await saveAs(page, "Second deck");

  await switchLanguage(page, /Deutsch/);
  await expect(page.getByLabel("Zauber suchen")).toBeVisible();
  await selectDeckSpell(page, /Feuerball.*Vorschau/);
  editor = await openNotes(page, "Komponentennotizen bearbeiten");
  await expect(editor.getByLabel("Verbal-Komponente")).toHaveValue("");
  await editor.getByLabel("Verbal-Komponente").fill("Deutsche Notiz");
  await editor.getByRole("button", { name: "Zauber speichern" }).click();
  await expect(
    preview(page)
      .getByText(/Deutsche Notiz/)
      .first(),
  ).toBeVisible();
  await deck(page).getByRole("button", { name: "Speichern", exact: true }).click();

  await switchLanguage(page, /English/);
  await expect(
    preview(page)
      .getByText(/Second deck words/)
      .first(),
  ).toBeVisible();
  await openDeck(page, "First deck");
  await selectDeckSpell(page);
  await expect(
    preview(page)
      .getByText(/First deck words/)
      .first(),
  ).toBeVisible();
  await openDeck(page, "Second deck");
  await selectDeckSpell(page);
  await expect(
    preview(page)
      .getByText(/Second deck words/)
      .first(),
  ).toBeVisible();

  await page
    .getByRole("list", { name: "Spell results" })
    .getByRole("button", { name: /^Fireball/ })
    .first()
    .click();
  await expect(preview(page).first()).toBeVisible();
  await expect(preview(page)).not.toContainText("Second deck words");
  await expect(page.getByRole("button", { name: "Edit component notes" })).toHaveCount(0);
});

test("shows deck notes in card print but keeps table cells to component values", async ({
  page,
}) => {
  await addFireball(page);
  await selectDeckSpell(page);
  await writeNote(page, "Words for every view");

  await deck(page).getByRole("button", { name: "Print cards" }).click();
  await page
    .getByRole("dialog", { name: "Print spell cards" })
    .getByRole("button", { name: /^Print \d+ cards?$/ })
    .click();
  await expect(page.locator(".print-root")).toContainText("Words for every view");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  await page.getByRole("button", { name: "Table", exact: true }).click();
  const table = page.getByRole("table");
  await expect(table).not.toContainText("Words for every view");
  await page.getByRole("button", { name: "Print table", exact: true }).click();
  const print = page.getByRole("dialog", { name: "Table print preview" });
  await expect(print.locator(".table-print-preview")).not.toContainText("Words for every view");
  await print.getByRole("button", { name: "Print table", exact: true }).click();
  await expect(page.locator(".table-print-output")).not.toContainText("Words for every view");
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

  await page.keyboard.press("Escape");
  await table.getByRole("button", { name: "Read full spell for Fireball" }).click();
  await page
    .getByRole("dialog", { name: "Fireball" })
    .getByRole("button", { name: "Open Preview" })
    .click();
  await expect(
    preview(page)
      .getByText(/Words for every view/)
      .first(),
  ).toBeVisible();
});

test("propagates notes and rejects a conflicting draft in another tab", async ({
  page,
  context,
}) => {
  await addFireball(page);
  await selectDeckSpell(page);
  const other = await context.newPage();
  await other.goto("/");
  await selectDeckSpell(other);
  const editor = await openNotes(page);
  await editor.getByLabel("Verbal description").fill("Keep my draft");
  await writeNote(other, "Saved from other tab");
  await editor.getByRole("button", { name: "Save spell" }).click();
  await expect(editor.getByRole("alert")).toContainText("The active deck changed");
  await expect(editor.getByLabel("Verbal description")).toHaveValue("Keep my draft");
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(
    preview(page)
      .getByText(/Saved from other tab/)
      .first(),
  ).toBeVisible();
  const clear = await openNotes(other);
  await clear.getByRole("button", { name: "Clear notes" }).click();
  await expect(preview(page).getByText(/Saved from other tab/)).toHaveCount(0);
});
