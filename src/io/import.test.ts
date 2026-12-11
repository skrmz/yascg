import { beforeEach, describe, expect, it } from "vite-plus/test";
import { db } from "@/db/database.ts";
import { analyzeCustomImport, applyCustomImport, ImportConflictError } from "@/io/import-custom.ts";
import { buildCustomSpellsPayload } from "@/io/export.ts";
import { customSpellExportPayloadSchema } from "@/domain/payloads.ts";
import { putCustomSpell, createCustomSpellCopy } from "@/db/custom-spells.ts";
import { makeCustomSpell, makeSpell } from "@/test/fixtures/spells.ts";

function payload(spells: unknown[]): string {
  return JSON.stringify({ type: "custom-spells", spells });
}

function payloadWithOverrides(spells: unknown[], overrides?: unknown[]): string {
  const body: Record<string, unknown> = { type: "custom-spells", spells };
  if (overrides !== undefined) body.srdSpellOverrides = overrides;
  return JSON.stringify(body);
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("custom spell import analysis", () => {
  it("round-trips an optional mechanics snapshot and rejects malformed nested data", async () => {
    const spell = makeCustomSpell({
      id: "with-mechanics",
      mechanics: { attack: false, save: true, saves: [{ ability: "WIS" }] },
    });
    const exported = buildCustomSpellsPayload([spell, makeCustomSpell({ id: "legacy" })]);
    const imported = analyzeCustomImport(JSON.stringify(exported), []);
    expect(imported.ok).toBe(true);
    if (!imported.ok) throw new Error("Custom spell export could not be imported");
    await applyCustomImport(imported.plan, "overwrite", new Map());
    expect((await db.customSpells.get(spell.id))?.mechanics).toEqual(spell.mechanics);
    expect(await db.customSpells.get("legacy")).not.toHaveProperty("mechanics");
    expect(
      analyzeCustomImport(
        payload([
          { ...spell, mechanics: { attack: true, save: false, saves: [{ ability: "WIS" }] } },
        ]),
        [],
      ).ok,
    ).toBe(false);
  });

  it("accepts a valid payload", () => {
    const analysis = analyzeCustomImport(payload([makeCustomSpell({ id: "c1" })]), []);
    expect(analysis.ok).toBe(true);
    if (analysis.ok) {
      expect(analysis.plan.entries).toHaveLength(1);
    }
  });

  it("rejects a wrong payload type", () => {
    const analysis = analyzeCustomImport(JSON.stringify({ type: "deck", spells: [] }), []);
    expect(analysis.ok).toBe(false);
  });

  it("rejects unknown top-level fields", () => {
    const analysis = analyzeCustomImport(
      JSON.stringify({
        type: "custom-spells",
        spells: [],
        extra: true,
      }),
      [],
    );
    expect(analysis.ok).toBe(false);
  });

  it("rejects missing required fields", () => {
    const analysis = analyzeCustomImport(payload([{ id: "c1", name: "Incomplete" }]), []);
    expect(analysis.ok).toBe(false);
  });

  it("rejects duplicate IDs inside the file", () => {
    const analysis = analyzeCustomImport(
      payload([makeCustomSpell({ id: "c1" }), makeCustomSpell({ id: "c1" })]),
      [],
    );
    expect(analysis.ok).toBe(false);
    if (!analysis.ok) expect(analysis.error.key).toBe("importExport.error.duplicateId");
  });

  it("rejects SRD-sourced records", () => {
    const srd = makeCustomSpell({ id: "c1", source: "SRD-5.2.1" });
    const analysis = analyzeCustomImport(payload([srd]), []);
    expect(analysis.ok).toBe(false);
    if (!analysis.ok) expect(analysis.error.key).toBe("importExport.error.sourceNotCustom");
  });

  it("rejects class identifiers outside the 12 core classes", () => {
    const analysis = analyzeCustomImport(
      payload([makeCustomSpell({ id: "c1", classes: ["Artificer"] })]),
      [],
    );
    expect(analysis.ok).toBe(false);
  });

  it("remaps reserved srd- custom IDs to UUIDs", () => {
    const analysis = analyzeCustomImport(payload([makeCustomSpell({ id: "srd-forged" })]), []);
    expect(analysis.ok).toBe(true);
    if (analysis.ok) {
      expect(analysis.plan.remaps).toHaveLength(1);
      expect(analysis.plan.entries[0].record.id.startsWith("srd-")).toBe(false);
    }
  });

  it("detects collisions with existing custom spells", () => {
    const existing = makeCustomSpell({ id: "c1", name: "Existing" });
    const analysis = analyzeCustomImport(
      payload([makeCustomSpell({ id: "c1", name: "Incoming" })]),
      [existing],
    );
    expect(analysis.ok).toBe(true);
    if (analysis.ok) {
      expect(analysis.plan.collisions).toHaveLength(1);
      expect(analysis.plan.collisions[0].existingName).toBe("Existing");
    }
  });
});

describe("custom spell import commit", () => {
  it("imports and reports counts", async () => {
    const analysis = analyzeCustomImport(payload([makeCustomSpell({ id: "c1" })]), []);
    if (!analysis.ok) throw new Error("expected ok");
    const counts = await applyCustomImport(analysis.plan, "skip", new Map());
    expect(counts.imported).toBe(1);
    expect(await db.customSpells.get("c1")).toBeDefined();
  });

  it("aborts when a collision target changed since review", async () => {
    const existing = await putCustomSpell(makeCustomSpell({ id: "c1", name: "Existing" }));
    const analysis = analyzeCustomImport(
      payload([makeCustomSpell({ id: "c1", name: "Incoming" })]),
      [existing],
    );
    if (!analysis.ok) throw new Error("expected ok");
    const fingerprints = new Map(
      analysis.plan.collisions.map((collision) => [collision.id, collision.fingerprint]),
    );
    await putCustomSpell({ ...existing, name: "Changed elsewhere" });
    await expect(
      applyCustomImport(analysis.plan, "overwrite", fingerprints),
    ).rejects.toBeInstanceOf(ImportConflictError);
    expect((await db.customSpells.get("c1"))?.name).toBe("Changed elsewhere");
  });

  it("keeps both by assigning a fresh UUID", async () => {
    const existing = await putCustomSpell(makeCustomSpell({ id: "c1", name: "Existing" }));
    const analysis = analyzeCustomImport(
      payload([makeCustomSpell({ id: "c1", name: "Incoming" })]),
      [existing],
    );
    if (!analysis.ok) throw new Error("expected ok");
    const fingerprints = new Map(
      analysis.plan.collisions.map((collision) => [collision.id, collision.fingerprint]),
    );
    const counts = await applyCustomImport(analysis.plan, "keep-both", fingerprints);
    expect(counts.copied).toBe(1);
    expect((await db.customSpells.get("c1"))?.name).toBe("Existing");
    expect(await db.customSpells.toArray()).toHaveLength(2);
  });
});

describe("custom-spell export and legacy import", () => {
  it("exports custom spells through the original envelope", () => {
    const body = buildCustomSpellsPayload([makeCustomSpell({ id: "c1" }), makeSpell()]);
    expect(body).toEqual({ type: "custom-spells", spells: [makeCustomSpell({ id: "c1" })] });
    expect(customSpellExportPayloadSchema.safeParse(body).success).toBe(true);
  });

  it("rejects a legacy override field that is not an array", () => {
    expect(
      analyzeCustomImport(
        JSON.stringify({ type: "custom-spells", spells: [], srdSpellOverrides: {} }),
        [],
      ).ok,
    ).toBe(false);
  });

  it("reports all skipped legacy records and imports the valid custom spells", async () => {
    const custom = makeCustomSpell({ id: "c1" });
    const text = payloadWithOverrides(
      [custom],
      [
        { spellId: "srd-fireball", locale: "en", verbalDescription: "Speak" },
        { spellId: "unknown", extra: true },
        null,
      ],
    );
    const analysis = analyzeCustomImport(text, []);
    if (!analysis.ok) throw new Error("expected ok");
    expect(analysis.plan.skippedLegacyOverrides).toBe(3);
    expect(await applyCustomImport(analysis.plan, "skip", new Map())).toMatchObject({
      imported: 1,
    });
    expect(await db.customSpells.get(custom.id)).toEqual(custom);
  });
});

describe("custom-spell copies through export and import", () => {
  const richSource = makeSpell({
    id: "srd-rich",
    name: "Rich Spell",
    subclasses: ["Wizard: Evocation"],
    savingThrow: "DEX",
    damageTypes: ["Fire"],
    components: {
      verbal: true,
      somatic: true,
      material: false,
      componentsDisplayOverride: "V, S",
    },
  });

  it("preserves the UUID and every copied field when importing into an empty store", async () => {
    const copy = createCustomSpellCopy(richSource);
    const body = buildCustomSpellsPayload([copy]);

    expect(body.spells[0].id).toBe(copy.id);

    const analysis = analyzeCustomImport(JSON.stringify(body), []);
    if (!analysis.ok) throw new Error("expected ok");
    await applyCustomImport(analysis.plan, "skip", new Map());

    const stored = await db.customSpells.get(copy.id);
    expect(stored).toEqual(copy);
  });

  it("uses the existing collision review for an already-present UUID", async () => {
    const copy = createCustomSpellCopy(richSource);
    const existing = await putCustomSpell({ ...copy, name: "Existing" });
    const body = buildCustomSpellsPayload([copy]);

    const analysis = analyzeCustomImport(JSON.stringify(body), [existing]);
    if (!analysis.ok) throw new Error("expected ok");
    expect(analysis.plan.collisions).toHaveLength(1);

    const fingerprints = new Map(
      analysis.plan.collisions.map((collision) => [collision.id, collision.fingerprint]),
    );
    const counts = await applyCustomImport(analysis.plan, "keep-both", fingerprints);
    expect(counts.copied).toBe(1);
    expect(await db.customSpells.count()).toBe(2);
    expect(await db.customSpells.get(copy.id)).toBeDefined();
  });
});
