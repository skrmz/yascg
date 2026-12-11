import { db } from "@/db/database.ts";
import { INITIAL_COLLECTION_GENERATION, writeCollection } from "@/db/collection-state.ts";
import { LIMITS, spellSchema, type Spell } from "@/domain/spells";
import { CUSTOM_SPELLS_TYPE, customSpellImportPayloadSchema, readType } from "@/domain/payloads";
import { newUuid } from "@/domain/ids";
import { AppError, message, type MessageDescriptor } from "@/locales/messages.ts";

export interface CustomImportEntry {
  record: Spell;
  remappedFrom?: string;
  collision?: { id: string; existingName: string };
}

export interface CustomImportCollision {
  id: string;
  existingName: string;
  incomingName: string;
  fingerprint: string;
}

export interface CustomImportPlan {
  entries: CustomImportEntry[];
  remaps: Array<{ from: string; to: string }>;
  collisions: CustomImportCollision[];
  skippedLegacyOverrides: number;
}

export type CustomImportAnalysis =
  | { ok: true; plan: CustomImportPlan }
  | { ok: false; error: MessageDescriptor };

export type CollisionStrategy = "overwrite" | "keep-both" | "skip";

export interface CustomImportCounts {
  imported: number;
  overwritten: number;
  copied: number;
  skipped: number;
  remapped: number;
}

export class ImportConflictError extends AppError {
  constructor(message: MessageDescriptor, diagnostic?: string) {
    super(message, diagnostic);
    this.name = "ImportConflictError";
  }
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function fingerprint(spell: Spell): string {
  return JSON.stringify(spell);
}

export function analyzeCustomImport(
  text: string,
  existing: readonly Spell[],
): CustomImportAnalysis {
  if (byteLength(text) > LIMITS.IMPORT_BYTES_MAX) {
    return { ok: false, error: message("importExport.error.fileTooLargeCustom") };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, error: message("importExport.error.invalidJson") };
  }
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: message("importExport.error.payloadObject") };
  }
  const type = readType(raw);
  if (type !== CUSTOM_SPELLS_TYPE) {
    return {
      ok: false,
      error: type
        ? message("importExport.error.expectedType", {
            expected: CUSTOM_SPELLS_TYPE,
            actual: type,
          })
        : message("importExport.error.expectedTypeMissing", { expected: CUSTOM_SPELLS_TYPE }),
    };
  }
  const parsed = customSpellImportPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: message("importExport.error.invalidPayload", {
        path: issue?.path.join(".") || "payload",
      }),
    };
  }
  const spells = parsed.data.spells;
  const existingById = new Map(existing.map((spell) => [spell.id, spell]));
  const entries: CustomImportEntry[] = [];
  const remaps: Array<{ from: string; to: string }> = [];
  const collisions: CustomImportCollision[] = [];
  const seenInputIds = new Set<string>();
  const finalIds = new Set<string>();

  for (const spell of spells) {
    if (spell.source !== "Custom") {
      return {
        ok: false,
        error: message("importExport.error.sourceNotCustom", {
          name: spell.name,
          source: spell.source,
        }),
      };
    }
    if (seenInputIds.has(spell.id)) {
      return {
        ok: false,
        error: message("importExport.error.duplicateId", { id: spell.id }),
      };
    }
    seenInputIds.add(spell.id);

    let record = spell;
    let remappedFrom: string | undefined;
    if (spell.id.startsWith("srd-")) {
      const replacement = newUuid();
      remappedFrom = spell.id;
      record = { ...spell, id: replacement };
      remaps.push({ from: spell.id, to: replacement });
    }
    if (finalIds.has(record.id)) {
      return {
        ok: false,
        error: message("importExport.error.duplicateFinalId", { id: record.id }),
      };
    }
    finalIds.add(record.id);

    const entry: CustomImportEntry = { record };
    if (remappedFrom) entry.remappedFrom = remappedFrom;

    const existingMatch = existingById.get(record.id);
    if (existingMatch) {
      entry.collision = { id: record.id, existingName: existingMatch.name };
      collisions.push({
        id: record.id,
        existingName: existingMatch.name,
        incomingName: record.name,
        fingerprint: fingerprint(existingMatch),
      });
    }
    entries.push(entry);
  }

  return {
    ok: true,
    plan: {
      entries,
      remaps,
      collisions,
      skippedLegacyOverrides: parsed.data.srdSpellOverrides?.length ?? 0,
    },
  };
}

/**
 * Commits an analyzed plan in a single transaction. Collision
 * targets are re-read and verified against the reviewed fingerprints; any change
 * aborts the whole batch so the user must re-run collision review.
 */
export async function applyCustomImport(
  plan: CustomImportPlan,
  strategy: CollisionStrategy,
  reviewedFingerprints: ReadonlyMap<string, string>,
  generation = INITIAL_COLLECTION_GENERATION,
): Promise<CustomImportCounts> {
  const counts: CustomImportCounts = {
    imported: 0,
    overwritten: 0,
    copied: 0,
    skipped: 0,
    remapped: plan.remaps.length,
  };
  return writeCollection(generation, [db.customSpells], async (markChanged) => {
    const finalRecords: Spell[] = [];
    for (const entry of plan.entries) {
      if (entry.collision) {
        const reviewed = reviewedFingerprints.get(entry.collision.id);
        const current = await db.customSpells.get(entry.collision.id);
        if (!current || !reviewed || fingerprint(current) !== reviewed) {
          throw new ImportConflictError(
            message("importExport.error.collisionChanged", { id: entry.collision.id }),
            `Custom spell "${entry.collision.id}" changed since collision review; re-run the import review.`,
          );
        }
        if (strategy === "skip") {
          counts.skipped += 1;
          continue;
        }
        if (strategy === "keep-both") {
          finalRecords.push(spellSchema.parse({ ...entry.record, id: newUuid() }));
          counts.copied += 1;
          continue;
        }
        finalRecords.push(spellSchema.parse({ ...entry.record, id: entry.collision.id }));
        counts.overwritten += 1;
        continue;
      }
      finalRecords.push(spellSchema.parse(entry.record));
      counts.imported += 1;
    }
    for (const record of finalRecords) {
      await db.customSpells.put(record);
      markChanged();
    }
    return counts;
  });
}
