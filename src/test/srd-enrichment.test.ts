import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import {
  joinCandidates,
  loadEnrichment,
  membershipDifferences,
  readFixture,
} from "../../scripts/srd/enrichment.ts";
import { buildSrdArtifacts } from "../../scripts/normalize-srd.ts";
import { spellSchema, cachedBundledSrdSpellSchema, type Spell } from "../domain/spells.ts";
import { createCustomSpellCopy } from "../db/custom-spells.ts";

const directory = "data/srd/enrichment";
const english = JSON.parse(readFileSync("src/data/spells.srd.json", "utf8")) as Spell[];
const german = JSON.parse(readFileSync("src/data/spells.srd.de.json", "utf8")) as Spell[];
const mechanics = (index: string) => english.find(({ id }) => id === `srd-${index}`)?.mechanics;
const canonical = { id: "srd-test", name: "Test", school: "Evocation", level: 1 } as const;
const candidate = {
  pk: "srd-2024_test",
  fields: {
    name: "Test",
    school: "evocation",
    level: 1,
    attack_roll: false,
    saving_throw_ability: "",
    material_consumed: false,
  },
} as const;

describe("SRD mechanics audit", () => {
  it("uses anchored keys, explicit aliases, and unique Unicode names", () => {
    const alias = { ...candidate, pk: "srd-2024_testalias" };
    const accented = { ...canonical, id: "srd-accented", name: "Tést Space" };
    const spaced = {
      ...candidate,
      pk: "srd-2024_other",
      fields: { ...candidate.fields, name: "  Te\u0301st   SPACE " },
    };
    expect(joinCandidates([canonical], [candidate], {}).matches.get(canonical.id)).toEqual(
      candidate,
    );
    expect(
      joinCandidates([canonical], [alias], { [canonical.id]: alias.pk }).matches.get(canonical.id),
    ).toEqual(alias);
    expect(joinCandidates([accented], [spaced], {}).matches.get(accented.id)).toEqual(spaced);
    expect(joinCandidates([canonical], [spaced], {})).toMatchObject({
      unmatched: [canonical.id],
      sourceOnly: [spaced.pk],
    });
  });

  it("fails on duplicate keys, ambiguous names, and identity conflicts", () => {
    expect(() => joinCandidates([canonical], [candidate, candidate], {})).toThrow(
      /Duplicate Open5e key/,
    );
    const fallback = [
      { ...candidate, pk: "srd-2024_first" },
      { ...candidate, pk: "srd-2024_second" },
    ];
    expect(() => joinCandidates([canonical], fallback, {})).toThrow(/Ambiguous Open5e name/);
    expect(() => joinCandidates([{ ...canonical, level: 2 }], [candidate], {})).toThrow(
      /Conflicting Open5e identity/,
    );
    expect(() =>
      joinCandidates([canonical], [{ ...candidate, pk: "xxsrd-2024_test" }], {}),
    ).toThrow(/Conflicting Open5e identity/);
  });

  it("compares the exact official name, level, and school set", () => {
    const changed = [
      { ...canonical, name: "test" },
      { ...canonical, level: 2 },
      { ...canonical, school: "Illusion" as const },
    ];
    for (const identity of changed) {
      expect(membershipDifferences([canonical], [identity])).toMatchObject({
        missingFromOfficial: [expect.any(String)],
        missingFromCanonical: [expect.any(String)],
      });
    }
    expect(() => membershipDifferences([canonical], [canonical, canonical])).toThrow(
      /Duplicate official identity/,
    );
  });

  it("validates the hash against the original bytes", () => {
    const bytes = Buffer.from(JSON.stringify([candidate]) + "\n");
    const hash = createHash("sha256").update(bytes).digest("hex");
    expect(readFixture(bytes, hash)).toEqual([candidate]);
    expect(() => readFixture(bytes.subarray(0, -1), hash)).toThrow(/SHA-256/);
  });

  it("reproduces the committed artifacts and retains override provenance", async () => {
    const first = await loadEnrichment(directory, english);
    const second = await loadEnrichment(directory, english);
    expect(first.report).toEqual(second.report);
    expect(first.report.sourceCounts).toEqual({ canonical: 339, official: 339 });
    expect(first.report.membership).toEqual({ missingFromOfficial: [], missingFromCanonical: [] });
    expect(first.report.counts).toMatchObject({ reviewedEffects: 339, unknown: 0 });
    expect(first.candidateAudit).toBeUndefined();
    expect(first.report.overrides).toContainEqual(
      expect.objectContaining({
        id: "srd-chromatic-orb",
        citation: expect.stringMatching(/#page=115$/),
        reason: expect.stringContaining("retained diamond"),
      }),
    );
    await expect(
      buildSrdArtifacts({
        inputDir: "data/srd",
        outputDir: "src/data",
        check: true,
        enrichment: { inputDir: directory, reportFile: `${directory}/report.json` },
      }),
    ).resolves.toMatchObject({ english: expect.arrayContaining([english[0]]) });
    for (const [locale, spells] of [
      ["en", english],
      ["de", german],
    ] as const) {
      for (const spell of spells) {
        const reviewed = first.mechanicsById.get(spell.id);
        const expected = JSON.parse(JSON.stringify(reviewed), (_key, value: unknown) =>
          value && typeof value === "object" && "en" in value && "de" in value
            ? value[locale]
            : value,
        );
        expect(spell.mechanics).toEqual(expected);
        expect(spellSchema.parse(spell)).toEqual(spell);
      }
    }
    expect(english).toHaveLength(339);
    expect(new Set(english.map(({ id }) => id)).size).toBe(339);
  });

  it("preserves copied mechanics and accepts legacy SRD data", async () => {
    const orb = english.find(({ id }) => id === "srd-chromatic-orb")!;
    const { mechanics: _mechanics, ...legacy } = orb;
    expect(legacy).not.toHaveProperty("mechanics");
    expect(spellSchema.parse(legacy)).toEqual(legacy);
    expect(spellSchema.parse(orb)).toEqual(orb);
    const copy = createCustomSpellCopy(orb);
    expect(copy.mechanics).toEqual(orb.mechanics);
    expect(copy.mechanics?.events?.[0]).not.toBe(orb.mechanics?.events?.[0]);
    const { mechanicsById } = await loadEnrichment(directory, english);
    const previouslyCached = { ...orb, mechanics: mechanicsById.get(orb.id) };
    expect(cachedBundledSrdSpellSchema("en").parse(previouslyCached).mechanics).toEqual(
      orb.mechanics,
    );
    expect(cachedBundledSrdSpellSchema("de").parse(previouslyCached).mechanics).toEqual(
      german.find(({ id }) => id === orb.id)?.mechanics,
    );
  });

  it("captures reviewed attack, save, and effect details", () => {
    expect(mechanics("chromatic-orb")).toMatchObject({
      attack: true,
      save: false,
      attackTypes: ["ranged"],
      events: [
        {
          amount: "3d8",
          types: ["acid", "cold", "fire", "lightning", "poison", "thunder"],
          chooseType: true,
          scaling: { by: "slot", above: 1, increment: "1d8" },
        },
      ],
      material: { cost: 50, minimum: true, consumed: false, item: "Diamond" },
    });
    expect(mechanics("fireball")).toMatchObject({
      attack: false,
      save: true,
      saves: [{ ability: "DEX" }],
      events: [{ amount: "8d6", outcome: "halfOnSave" }],
    });
    expect(mechanics("forbiddance")?.material?.detail).toContain("only on the last casting");
    expect(mechanics("forbiddance")).not.toHaveProperty("restriction");
    expect(mechanics("create-undead")?.restriction).toBe("Cast only at night.");
    expect(mechanics("guardian-of-faith")?.restriction).toContain("60 damage");
    expect(mechanics("ice-knife")).toMatchObject({
      attack: true,
      save: true,
      saves: [{ ability: "DEX" }],
      events: [
        { amount: "1d10", types: ["piercing"] },
        { amount: "2d6", types: ["cold"], outcome: "noneOnSave" },
      ],
    });
    expect(mechanics("acid-splash")?.events?.[0].scaling).toEqual({
      by: "character",
      increment: "1d6",
      levels: [5, 11, 17],
    });
    expect(mechanics("chill-touch")?.attackTypes).toEqual(["melee"]);
    expect(mechanics("alter-self")).toMatchObject({
      attack: false,
      events: [{ condition: expect.stringContaining("unarmed strike") }],
    });
    expect(mechanics("command")).toMatchObject({
      effect: expect.stringContaining("Only Grovel"),
      targetScaling: { above: 1, additional: 1 },
    });
    expect(mechanics("cure-wounds")?.events).toEqual([
      { kind: "healing", amount: "2d8 + MOD", scaling: { above: 1, by: "slot", increment: "2d8" } },
    ]);
    expect(mechanics("lesser-restoration")?.effect).toContain("one condition");
    expect(mechanics("alarm")).toMatchObject({
      attack: false,
      save: false,
      effect: expect.stringContaining("Audible or mental"),
    });
  });

  it("distinguishes spell rolls, repeat saves, fixed DCs, checks, and creature attacks", () => {
    expect(mechanics("arcane-hand")).toMatchObject({
      attack: true,
      attackCondition: expect.stringContaining("Clenched Fist"),
      saves: [{ ability: "STR" }, { ability: "DEX" }],
    });
    expect(mechanics("hold-person")?.saves).toEqual([{ ability: "WIS", repeat: true }]);
    expect(mechanics("contact-other-plane")?.saves).toMatchObject([{ ability: "INT", dc: 15 }]);
    expect(mechanics("minor-illusion")).toMatchObject({ attack: false, save: false });
    expect(mechanics("summon-dragon")).toMatchObject({ attack: false, save: false });
    expect(mechanics("true-strike")).toMatchObject({ attack: false, save: false });
  });
});
