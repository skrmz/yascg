import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import i18n from "@/i18n.ts";
import { AboutDialog, SRD_ATTRIBUTION } from "./AboutDialog.tsx";

async function setLocale(code: string) {
  await act(async () => {
    await i18n.changeLanguage(code);
  });
}

function getAttribution(dialog: HTMLElement) {
  const paragraph = dialog.querySelector<HTMLParagraphElement>('p[lang="en"]');
  expect(paragraph).not.toBeNull();
  expect(paragraph?.textContent).toBe(SRD_ATTRIBUTION);
  return paragraph as HTMLParagraphElement;
}

afterEach(async () => {
  await setLocale("en");
});

describe("AboutDialog", () => {
  it("shows the build version and commit", () => {
    render(<AboutDialog open onOpenChange={() => {}} />);
    expect(screen.getByText("Version")).not.toBeNull();
    expect(screen.getByText(`v` + __APP_VERSION__)).not.toBeNull();
    expect(screen.getByText("Commit")).not.toBeNull();
    expect(screen.getByText(__APP_COMMIT__)).not.toBeNull();
  });

  it("renders the feature list and legal attribution", () => {
    render(<AboutDialog open onOpenChange={() => {}} />);

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByRole("listitem").length).toBeGreaterThan(0);
    getAttribution(dialog);
  });

  it("renders the attribution links as external links", () => {
    render(<AboutDialog open onOpenChange={() => {}} />);

    const dialog = screen.getByRole("dialog");
    getAttribution(dialog);

    const links = within(dialog).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://www.dndbeyond.com/srd",
      "https://creativecommons.org/licenses/by/4.0/",
    ]);
    for (const link of links) {
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("renders localized content", async () => {
    await setLocale("de");
    render(<AboutDialog open onOpenChange={() => {}} />);

    const dialog = screen.getByRole("dialog");
    const features = within(dialog).getAllByRole("listitem");
    expect(features.length).toBeGreaterThan(0);
    expect(features.every((item) => (item.textContent ?? "").trim().length > 0)).toBe(true);
    getAttribution(dialog);
  });

  it("closes on Escape", async () => {
    const onOpenChange = vi.fn();
    render(<AboutDialog open onOpenChange={onOpenChange} />);

    const user = userEvent.setup();
    await user.keyboard("{Escape}");

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
