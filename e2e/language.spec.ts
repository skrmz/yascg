import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const spellListDownloads = [
  {
    locale: "en",
    menu: "Open menu",
    guide: "Custom Spells Guide",
    link: "Download the list of non-SRD spells",
    results: "339 results",
  },
  {
    locale: "de",
    menu: "Menü öffnen",
    guide: "Leitfaden für eigene Zauber",
    link: "Liste der nicht im SRD enthaltenen Zauber herunterladen",
    results: "339 Ergebnisse",
  },
] as const;

for (const { locale, menu, guide, link, results } of spellListDownloads) {
  test(`downloads the ${locale} missing spell list as Markdown while offline`, async ({
    page,
    context,
  }) => {
    await page.addInitScript(
      (language) => localStorage.setItem("spellCards.language", language),
      locale,
    );
    await page.goto("/");
    await expect(page.getByText(results, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: menu }).click();
    await page.getByRole("menuitem", { name: guide }).click();
    const downloadLink = page
      .getByRole("dialog", { name: guide })
      .getByRole("link", { name: link });
    await context.setOffline(true);
    const [download] = await Promise.all([page.waitForEvent("download"), downloadLink.click()]);
    const filename = `missing-spells-from-phb.${locale}.md`;
    expect(download.suggestedFilename()).toBe(filename);
    expect(await readFile(await download.path(), "utf8")).toBe(
      await readFile(new URL(`../docs/${filename}`, import.meta.url), "utf8"),
    );
  });
}

async function switchLanguage(page: import("@playwright/test").Page, option: RegExp) {
  await page.getByRole("button", { name: /Spell data language|Sprache der Zauber/ }).click();
  await page
    .getByRole("listbox", { name: /Spell data languages|Sprachen der Zauber/ })
    .getByRole("option", { name: option })
    .click();
}

// The bundled German dataset is a complete 339-spell translation, so switching
// languages never makes an SRD deck entry unavailable and never prompts.
test("switching to the complete German dataset keeps deck spells available and printable", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Search spells").fill("Fireball");
  await page
    .getByRole("button", { name: /Add Fireball/ })
    .first()
    .click();

  await switchLanguage(page, /Deutsch/);

  // A complete translation has no unavailable entries, so no confirmation shows.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Deutsch/ })).toBeVisible();

  const deck = page.getByRole("region", { name: "Aktives Deck" });
  await expect(
    deck
      .locator("#deck-entries")
      .getByRole("button", { name: "Feuerball in der Vorschau anzeigen", exact: true }),
  ).toBeVisible();
  await expect(deck.getByText("1 Eintrag")).toBeVisible();
  await expect(deck.getByText(/1 druckbar/)).toHaveCount(0);
  await expect(deck.getByText(/Nicht in de/)).toHaveCount(0);
});

test("the complete German library exposes all 339 spells under German names", async ({ page }) => {
  await page.goto("/");
  await switchLanguage(page, /Deutsch/);

  const library = page.getByRole("region", { name: "Zauberbibliothek" });
  await expect(library).toBeVisible();
  await expect(page.getByText("339 Ergebnisse")).toBeVisible();

  const search = page.getByLabel("Zauber suchen");
  await search.fill("Befehl");
  await expect(library.getByText("Befehl", { exact: true })).toBeVisible();
  await search.fill("Feuerball");
  await expect(library.getByText("Feuerball", { exact: true })).toBeVisible();
});

test("a persisted German preference initializes the document and full chrome in German", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("spellCards.language", "de"));
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(page.getByRole("region", { name: "Zauberbibliothek" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Sprache der Zauber/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menü öffnen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Karten drucken" })).toBeVisible();
  await expect(page.getByText("339 Ergebnisse")).toBeVisible();
});

test.describe("browser language default", () => {
  test.use({ locale: "de-DE" });

  test("starts in German when the browser prefers German and no preference is stored", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    await expect(page.getByRole("region", { name: "Zauberbibliothek" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Sprache der Zauber/ })).toBeVisible();
  });
});

test.describe("unsupported browser language default", () => {
  test.use({ locale: "fr-FR" });

  test("starts in English when the browser language is neither English nor German", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("region", { name: "Spell library" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Spell data language/ })).toBeVisible();
  });
});

test("German localizes about, import/export and print dialogs", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("spellCards.language", "de"));
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Zauberbibliothek" })).toBeVisible();

  await page.getByRole("button", { name: "Menü öffnen" }).click();
  await page.getByRole("menuitem", { name: "Über die App" }).click();
  const about = page.getByRole("dialog");
  await expect(about.getByRole("listitem").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(about).toBeHidden();

  await page.getByRole("button", { name: "Menü öffnen" }).click();
  await page.getByRole("menuitem", { name: "Leitfaden für eigene Zauber" }).click();
  const guide = page.getByRole("dialog", { name: "Leitfaden für eigene Zauber" });
  await expect(
    guide.getByRole("heading", { name: "Leitfaden für eigene Zauber", level: 3 }),
  ).toBeVisible();
  await expect(guide.getByRole("button", { name: "Code kopieren" }).first()).toBeVisible();
  await expect(guide.locator("pre").filter({ hasText: '"type": "custom-spells"' })).toBeVisible();
  await guide.getByRole("button", { name: "Schließen" }).click();

  await page.getByLabel("Zauber suchen").fill("Feuerball");
  await page
    .getByRole("button", { name: /Feuerball zum aktiven Deck hinzufügen/ })
    .first()
    .click();

  await page.getByRole("button", { name: "Deck-Aktionen" }).click();
  await page.getByRole("menuitem", { name: "Deck importieren/exportieren" }).click();
  const deckImportDialog = page.getByRole("dialog", {
    name: "Deck importieren/exportieren",
  });
  await expect(deckImportDialog.getByText(/Deck-JSON enthält Komponentennotizen/)).toBeVisible();
  await deckImportDialog.getByRole("button", { name: "Schließen" }).first().click();

  await page.getByRole("button", { name: "Eigene Zauber importieren/exportieren" }).click();
  const customImportDialog = page.getByRole("dialog", {
    name: "Eigene Zauber importieren/exportieren",
  });
  await expect(customImportDialog.getByText(/Exportiere das Deck als JSON/)).toBeVisible();
  await customImportDialog.getByRole("button", { name: "Schließen" }).first().click();

  await page.getByRole("button", { name: "Karten drucken" }).first().click();
  const printDialog = page.getByRole("dialog", { name: "Zauberkarten drucken" });
  await expect(printDialog.getByText("Druckeinstellungen")).toBeVisible();
  await expect(printDialog.getByLabel("Papierformat")).toHaveValue("A4");
  await printDialog.getByRole("button", { name: "Abbrechen" }).click();
});

test("a failed interactive switch keeps the committed UI language", async ({ page }) => {
  await page.route("**/spells.srd.de.json", (route) => route.fulfill({ status: 500 }));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await switchLanguage(page, /Deutsch/);

  await expect(page.getByText(/Failed to load language "de"/)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("region", { name: "Spell library" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Spell data language/ })).toBeVisible();
});

test("a failed initial load falls back to English with a localized retry", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("spellCards.language", "de"));
  await page.route("**/spell-languages.json", (route) => route.fulfill({ status: 500 }));
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("Spell data could not be loaded. Please try again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Spell library" })).toBeVisible();
});
