import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { reviewedSrdMechanicsSchema } from "../../src/domain/srd-mechanics.ts";
import { SPELL_SCHOOLS, spellSchoolSchema, type Spell } from "../../src/domain/spells.ts";

const name = z.string().min(1);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const identity = z.object({
  name,
  level: z.int().min(0).max(9),
  school: spellSchoolSchema,
});
const sourceFields = z.object({
  name,
  level: identity.shape.level,
  school: z.enum(SPELL_SCHOOLS.map((value) => value.toLowerCase())),
  attack_roll: z.boolean(),
  saving_throw_ability: z.enum([
    "",
    "strength",
    "dexterity",
    "constitution",
    "intelligence",
    "wisdom",
    "charisma",
  ]),
  material_consumed: z.boolean(),
});
const fixtureRecord = z.object({
  pk: name,
  fields: sourceFields,
});
type Candidate = z.infer<typeof fixtureRecord>;
type Identity = z.infer<typeof identity>;

const manifestSchema = z.object({
  version: z.literal(1),
  official: z.strictObject({ url: z.url(), sha256: digest, count: z.int().positive() }),
});
const auditManifestSchema = manifestSchema.extend({
  open5e: z.strictObject({
    commit: z.string().regex(/^[a-f0-9]{40}$/),
    url: z.url(),
    sha256: digest,
    license: z.url(),
    attribution: name,
    count: z.int().positive(),
  }),
  aliases: z.record(z.string().startsWith("srd-"), z.string().startsWith("srd-2024_")),
});
const reviewSchema = z.strictObject({
  version: z.literal(1),
  spells: z.record(
    z.string().startsWith("srd-"),
    identity
      .extend({
        heading: name,
        page: z.int().min(107).max(175),
        mechanics: reviewedSrdMechanicsSchema,
        reason: name.optional(),
      })
      .strict(),
  ),
});

export function readFixture(bytes: Uint8Array, sha256: string): Candidate[] {
  if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
    throw new Error("Open5e fixture SHA-256 does not match the source manifest");
  }
  return z.array(fixtureRecord).parse(JSON.parse(Buffer.from(bytes).toString("utf8")));
}

function uniqueMap<T>(rows: readonly T[], key: (row: T) => string, label: string) {
  const map = new Map<string, T>();
  for (const row of rows) {
    const value = key(row);
    if (map.has(value)) throw new Error(`Duplicate ${label}: ${value}`);
    map.set(value, row);
  }
  return map;
}

export function membershipDifferences(
  canonical: readonly Identity[],
  official: readonly Identity[],
) {
  const key = ({ name, level, school }: Identity) => JSON.stringify([name, level, school]);
  const canonicalSet = uniqueMap(canonical, key, "canonical identity");
  const officialSet = uniqueMap(official, key, "official identity");
  return {
    missingFromOfficial: canonical.filter((spell) => !officialSet.has(key(spell))).map(key),
    missingFromCanonical: official.filter((spell) => !canonicalSet.has(key(spell))).map(key),
  };
}

function normalizedName(value: string) {
  return value.normalize("NFC").toLowerCase().trim().replace(/\s+/gu, " ");
}

export function joinCandidates(
  spells: readonly Pick<Spell, "id" | "name" | "level" | "school">[],
  candidates: readonly Candidate[],
  aliases: Record<string, string>,
) {
  const byKey = uniqueMap(candidates, ({ pk }) => pk, "Open5e key");
  const byName = Map.groupBy(candidates, ({ fields }) => normalizedName(fields.name));
  const used = new Set<string>();
  const matches = new Map<string, Candidate>();
  const unmatched: string[] = [];
  for (const id of Object.keys(aliases)) {
    if (!spells.some((spell) => spell.id === id) || !byKey.has(aliases[id])) {
      throw new Error(`Invalid Open5e alias: ${id} → ${aliases[id]}`);
    }
  }
  for (const spell of spells) {
    const key = spell.id.replace(/^srd-/, "srd-2024_");
    const named = byName.get(normalizedName(spell.name)) ?? [];
    const direct = byKey.get(key) ?? byKey.get(aliases[spell.id]);
    if (!direct && named.length > 1) throw new Error(`Ambiguous Open5e name: ${spell.name}`);
    const found = direct ?? named[0];
    if (!found) {
      unmatched.push(spell.id);
      continue;
    }
    const { fields, pk } = found;
    if (
      !pk.startsWith("srd-2024_") ||
      normalizedName(fields.name) !== normalizedName(spell.name) ||
      fields.level !== spell.level ||
      fields.school !== spell.school.toLowerCase()
    ) {
      throw new Error(`Conflicting Open5e identity: ${spell.id} → ${pk}`);
    }
    if (used.has(pk)) throw new Error(`Duplicate Open5e match: ${pk}`);
    used.add(pk);
    matches.set(spell.id, found);
  }
  return {
    matches,
    unmatched,
    sourceOnly: candidates.filter(({ pk }) => !used.has(pk)).map(({ pk }) => pk),
  };
}

async function json(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, "utf8")) as unknown;
}

export async function loadEnrichment(
  directory: string,
  canonical: readonly Spell[],
  fixture?: string,
) {
  const sources = await json(path.join(directory, "sources.json"));
  const manifest = manifestSchema.parse(sources);
  const { spells } = reviewSchema.parse(await json(path.join(directory, "review.v1.json")));
  const official = Object.values(spells);
  const membership = membershipDifferences(canonical, official);
  if (
    official.length !== manifest.official.count ||
    membership.missingFromCanonical.length ||
    membership.missingFromOfficial.length
  ) {
    throw new Error(
      `SRD source count or official membership mismatch: ${JSON.stringify(membership)}`,
    );
  }
  const candidateJoin = fixture
    ? await auditFixture(fixture, canonical, auditManifestSchema.parse(sources))
    : undefined;
  const mechanicsById = new Map<string, z.infer<typeof reviewedSrdMechanicsSchema>>();
  const conflicts = [];
  const overrides = [];
  const unknown = [];
  for (const spell of canonical) {
    const review = spells[spell.id];
    if (
      !review ||
      review.name !== spell.name ||
      normalizedName(review.heading.replaceAll("’", "'")) !==
        normalizedName(spell.name.replaceAll("’", "'")) ||
      review.level !== spell.level ||
      review.school !== spell.school
    ) {
      throw new Error(`Missing or conflicting official review: ${spell.id}`);
    }
    const { mechanics, reason } = review;
    const source = candidateJoin ? candidateJoin.matches.get(spell.id)?.fields : undefined;
    const citation = `${manifest.official.url}#page=${review.page}`;
    const details = [];
    if (source) {
      if (mechanics.attack !== null && source.attack_roll !== mechanics.attack) {
        details.push({
          field: "attack",
          candidate: source.attack_roll,
          reviewed: mechanics.attack,
        });
      }
      const abilities = [...new Set(mechanics.saves?.map(({ ability }) => ability) ?? [])];
      if (
        mechanics.save !== null &&
        (source.saving_throw_ability
          ? abilities.length !== 1 ||
            abilities[0].toLowerCase() !== source.saving_throw_ability.slice(0, 3)
          : mechanics.save)
      ) {
        details.push({
          field: "save",
          candidate: source.saving_throw_ability,
          reviewed: abilities,
        });
      }
      if (
        mechanics.material?.consumed !== undefined &&
        source.material_consumed !== mechanics.material.consumed
      ) {
        details.push({
          field: "materialConsumed",
          candidate: source.material_consumed,
          reviewed: mechanics.material.consumed,
        });
      }
    }
    const curated =
      mechanics.attackCondition ||
      mechanics.events ||
      mechanics.effect ||
      mechanics.material ||
      mechanics.targetScaling ||
      mechanics.restriction ||
      mechanics.saves?.some(({ dc, repeat, condition }) => dc || repeat || condition);
    if ((details.length || curated) && !reason)
      throw new Error(`Missing review reason: ${spell.id}`);
    if (details.length) conflicts.push({ id: spell.id, citation, reason, details });
    if (reason) overrides.push({ id: spell.id, citation, reason });
    const fields = [
      mechanics.attack === null && "attack",
      mechanics.save === null && "save",
      !mechanics.effect && !mechanics.events && "effect",
    ].filter(Boolean);
    if (fields.length) unknown.push({ id: spell.id, fields });
    mechanicsById.set(spell.id, mechanics);
  }
  return {
    mechanicsById,
    candidateAudit: candidateJoin
      ? {
          source: candidateJoin.source,
          matches: candidateJoin.matches.size,
          unmatched: candidateJoin.unmatched,
          sourceOnly: candidateJoin.sourceOnly,
          conflicts,
        }
      : undefined,
    report: {
      version: 2,
      sourceCounts: {
        canonical: canonical.length,
        official: official.length,
      },
      counts: {
        reviewedEntriesWithReasons: overrides.length,
        reviewedEffects:
          canonical.length - unknown.filter(({ fields }) => fields.includes("effect")).length,
        unknown: unknown.length,
      },
      membership,
      overrides,
      unknown,
    },
  };
}

async function auditFixture(
  file: string,
  canonical: readonly Spell[],
  { open5e, aliases }: z.infer<typeof auditManifestSchema>,
) {
  if (!open5e.url.includes(`/${open5e.commit}/`)) {
    throw new Error("Open5e source URL must contain the pinned commit");
  }
  const candidates = readFixture(await readFile(file), open5e.sha256);
  if (candidates.length !== open5e.count) throw new Error("Open5e source count mismatch");
  return { source: open5e.url, ...joinCandidates(canonical, candidates, aliases) };
}
