import { openDeckRename } from "./workspace-controls";
import { expect, test } from "@playwright/test";

test("loads the library and adds a spell to the active deck", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Spell Card Generator" })).toBeVisible();

  const search = page.getByLabel("Search spells");
  await search.fill("Fireball");

  const addButton = page.getByRole("button", { name: /Add Fireball to active deck/ });
  await expect(addButton).toBeVisible();
  await addButton.click();

  const deck = page.getByRole("region", { name: "Active deck" });
  await expect(
    deck
      .locator("#deck-entries")
      .getByRole("button", { name: "Show Fireball in Preview", exact: true }),
  ).toBeVisible();
});

test("rejects a duplicate spell with a bottom-right notification", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");

  const addButton = page.getByRole("button", { name: /Add Fireball to active deck/ });
  await addButton.click();
  const deck = page.getByRole("region", { name: "Active deck" });
  await expect(deck.getByText("1 entry")).toBeVisible();

  await addButton.click();
  await expect(page.getByText("Fireball is already in the active deck.")).toBeVisible();
  await expect(deck.getByText("1 entry")).toBeVisible();
});

test("renders a physical-size card preview", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  const card = page.locator(".card-preview-page").first();
  await expect(card).toBeVisible();
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  if (!box) return;
  // 2.5in x 3.5in at 96dpi.
  expect(Math.abs(box.width - 240)).toBeLessThan(3);
  expect(Math.abs(box.height - 336)).toBeLessThan(3);
});

test("saves a named deck and re-saves it through Open", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  const deck = page.getByRole("region", { name: "Active deck" });
  const name = await openDeckRename(page);
  await expect(
    deck
      .locator("#deck-entries")
      .getByRole("button", { name: "Show Fireball in Preview", exact: true }),
  ).toBeVisible();
  await name.fill("Test Deck");
  await name.press("Enter");

  await deck.getByRole("button", { name: "Save as…" }).click();
  const saveAs = page.getByRole("dialog", { name: "Save deck as" });
  await expect(saveAs.getByLabel("Active deck name")).toHaveValue("Test Deck");
  await saveAs.getByRole("button", { name: "Save", exact: true }).click();

  await expect(deck.getByText("Saved", { exact: true })).toBeVisible();

  await deck.getByRole("button", { name: "Open…" }).click();
  const openDialog = page.getByRole("dialog", { name: "Open deck" });
  await expect(openDialog.getByText("Test Deck")).toBeVisible();
  await openDialog.getByRole("button", { name: "Close" }).first().click();

  await page.getByLabel("Search spells").fill("Magic Missile");
  await page
    .getByRole("button", { name: /Add Magic Missile/ })
    .first()
    .click();

  await expect(deck.getByText("Unsaved changes")).toBeVisible();
  await deck.getByRole("button", { name: "Save", exact: true }).click();
  await expect(deck.getByText("Saved", { exact: true })).toBeVisible();
});

test("New deck keeps saved snapshots and Clear entries preserves association", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  const deck = page.getByRole("region", { name: "Active deck" });
  await expect(
    deck
      .locator("#deck-entries")
      .getByRole("button", { name: "Show Fireball in Preview", exact: true }),
  ).toBeVisible();
  const name = await openDeckRename(page);
  await name.fill("Kept Deck");
  await name.press("Enter");

  await deck.getByRole("button", { name: "Save as…" }).click();
  await page
    .getByRole("dialog", { name: "Save deck as" })
    .getByRole("button", { name: "Save", exact: true })
    .click();

  await deck.getByRole("button", { name: "Deck actions" }).click();
  await page.getByRole("menuitem", { name: "Clear entries" }).click();
  await page
    .getByRole("dialog", { name: "Clear all entries?" })
    .getByRole("button", { name: "Clear entries" })
    .click();

  await expect(deck.getByText("Unsaved changes")).toBeVisible();
  await expect(deck.getByText("0 entries")).toBeVisible();

  await deck.getByRole("button", { name: "Save", exact: true }).click();
  await expect(deck.getByText("Saved", { exact: true })).toBeVisible();

  await deck.getByRole("button", { name: "Open…" }).click();
  await expect(
    page.getByRole("dialog", { name: "Open deck" }).getByText("Kept Deck"),
  ).toBeVisible();
  await page
    .getByRole("dialog", { name: "Open deck" })
    .getByRole("button", { name: "Close" })
    .first()
    .click();

  await deck.getByRole("button", { name: "Deck actions" }).click();
  await page.getByRole("menuitem", { name: "Start new deck" }).click();
  const confirm = page.getByRole("dialog", { name: "Start a new deck?" });
  if (await confirm.isVisible()) {
    await confirm.getByRole("button", { name: "Start new deck" }).click();
  }

  await expect(deck.getByText("New deck", { exact: true })).toBeVisible();
  await deck.getByRole("button", { name: "Open…" }).click();
  await expect(
    page.getByRole("dialog", { name: "Open deck" }).getByText("Kept Deck"),
  ).toBeVisible();
});

test("opens spell details from the persistent header button", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  const details = page.getByRole("region", { name: "Spell preview" });
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await details.getByRole("button", { name: "Show details" }).click();

  const dialog = page.getByRole("dialog", { name: "Fireball" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Casting Time")).toBeVisible();
  await expect(dialog.getByText("Level 3 \u00b7 Evocation")).toBeVisible();

  const disclosure = dialog.getByRole("button", { name: "Mechanics summary" });
  const summary = dialog.locator(".spell-details-content + div .deck-table-summary-details");
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await expect(summary).toBeHidden();
  await disclosure.press("Space");
  await expect(disclosure).toHaveAttribute("aria-expanded", "true");
  await expect(summary).toBeVisible();
  await expect(summary.locator("dt")).toHaveText(["Attack / Save", "Effect", "Notes"]);
  await expect(summary).toContainText("8d6");
  await disclosure.press("Enter");
  await expect(disclosure).toHaveAttribute("aria-expanded", "false");
  await expect(summary).toBeHidden();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
});

test("opens card actions from the header action bar only", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  await page.getByRole("button", { name: "Show Fireball in Preview" }).click();
  const details = page.getByRole("region", { name: "Spell preview" });
  await expect(
    details.getByRole("button", { name: "Edit component notes", exact: true }),
  ).toBeVisible();

  await page.locator(".card-preview-frame").click({ button: "right" });
  await expect(page.getByRole("menuitem")).toHaveCount(0);

  await details.getByRole("button", { name: "Show details" }).click();
  await expect(page.getByRole("dialog", { name: "Fireball" })).toBeVisible();
});

test("does not open details from a single click on the card", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  await page.locator(".card-preview-page").first().click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("menuitem")).toHaveCount(0);
});
