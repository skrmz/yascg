import { describe, expect, it } from "vite-plus/test";
import { componentNotesSchema, withComponentNotes } from "./component-notes.ts";
import { deckEntriesEqual } from "./deck.ts";
import { makeCustomSpell } from "@/test/fixtures/spells.ts";
import { cloneEntries, makeEntry } from "@/db/active-deck.ts";
import { LIMITS } from "./spells.ts";

describe("deck component notes", () => {
  it("trims text, drops empty records, and bounds notes after trimming", () => {
    expect(
      componentNotesSchema.parse({
        en: { verbal: "  Words  ", somatic: " " },
        de: { verbal: " \n " },
      }),
    ).toEqual({ en: { verbal: "Words" } });
    expect(componentNotesSchema.parse({ en: {} })).toBeUndefined();
    expect(
      componentNotesSchema.safeParse({ en: { verbal: "x".repeat(LIMITS.META_MAX + 1) } }).success,
    ).toBe(false);
  });

  it("overlays only enabled components and preserves the source and unchanged identity", () => {
    const spell = makeCustomSpell({
      components: { verbal: true, verbalDescription: "Original", somatic: false, material: false },
    });
    expect(withComponentNotes(spell, { verbal: "Original", somatic: "Ignored" })).toBe(spell);
    expect(
      withComponentNotes(spell, { verbal: "Deck note", somatic: "Ignored" }).components,
    ).toEqual({ ...spell.components, verbalDescription: "Deck note" });
    expect(withComponentNotes(spell).components.verbalDescription).toBe("Original");
  });

  it("compares multilingual notes independently of key order and clones them deeply", () => {
    const entry = {
      ...makeEntry("srd-note", "SRD-5.2.1", "Note"),
      componentNotes: { en: { verbal: "Words" }, de: { somatic: "Geste" } },
    };
    const cloned = cloneEntries([entry]);
    expect(
      deckEntriesEqual(cloned, [
        { ...entry, componentNotes: { de: entry.componentNotes.de, en: entry.componentNotes.en } },
      ]),
    ).toBe(true);
    cloned[0].componentNotes!.en.verbal = "Changed";
    expect(entry.componentNotes.en.verbal).toBe("Words");
    expect(deckEntriesEqual(cloned, [entry])).toBe(false);
  });
});
