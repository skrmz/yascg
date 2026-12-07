import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Spell } from "../src/domain/spells.ts";
import { localizedSrdMechanicsSchema } from "../src/domain/srd-mechanics.ts";
import { discoverSrdInputs, displayNameForTag } from "./srd/discovery.ts";
import { SrdSourceError } from "./srd/common.ts";
import {
  MIGRATION_HINT,
  isCanonicalSourceShape,
  isLegacySourceShape,
  normalizeEnglish,
} from "./srd/english.ts";
import { normalizeSharedTranslation } from "./srd/shared-translation.ts";
import { validateTranslation } from "./srd/validate.ts";
import { loadEnrichment } from "./srd/enrichment.ts";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export interface ManifestEntry {
  code: string;
  displayName: string;
  dataset: string;
}

export interface BuildOptions {
  inputDir: string;
  outputDir: string;
  /** Directory holding static assets copied next to the datasets (favicon etc.). */
  staticSourceDir?: string;
  staticAssets?: readonly string[];
  enrichment?: { inputDir: string; reportFile: string; fixture?: string };
  check?: boolean;
  log?: (message: string) => void;
}

export interface BuildResult {
  english: Spell[];
  manifest: ManifestEntry[];
}

async function readJson(filePath: string, fileName: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch {
    throw new SrdSourceError(`source file not found`, fileName);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new SrdSourceError(
      `malformed JSON: ${error instanceof Error ? error.message : String(error)}`,
      fileName,
    );
  }
}

export async function buildSrdArtifacts(options: BuildOptions): Promise<BuildResult> {
  const log = options.log ?? (() => undefined);
  const inputs = await discoverSrdInputs(options.inputDir);

  const englishRaw = await readJson(inputs.english.filePath, inputs.english.fileName);
  const english = normalizeEnglish(englishRaw, inputs.english.fileName);
  if (english.length === 0) {
    throw new SrdSourceError(`canonical English dataset is empty`, inputs.english.fileName);
  }

  const englishById = new Map(english.map((spell) => [spell.id, spell]));
  const datasets = [{ code: "en", file: "spells.srd.json", spells: english }];
  const manifest: ManifestEntry[] = [
    { code: "en", displayName: displayNameForTag("en"), dataset: "/spells.srd.json" },
  ];

  for (const language of inputs.languages) {
    const raw = await readJson(language.filePath, language.fileName);
    if (isLegacySourceShape(raw)) {
      throw new SrdSourceError(MIGRATION_HINT, language.fileName);
    }
    if (!isCanonicalSourceShape(raw)) {
      throw new SrdSourceError(
        `unsupported translation source structure; checked-in data must match the canonical source shape (string "school", string[] "classes", V/S/M components)`,
        language.fileName,
      );
    }
    const translated = normalizeSharedTranslation(raw, language.fileName);
    validateTranslation(englishById, translated, language.fileName);

    const datasetFile = `spells.srd.${language.tag}.json`;
    datasets.push({ code: language.tag, file: datasetFile, spells: translated });
    manifest.push({
      code: language.tag,
      displayName: displayNameForTag(language.tag),
      dataset: `/${datasetFile}`,
    });
    log(`normalized ${language.fileName} (shared adapter): ${translated.length} spell(s)`);
  }

  const enrichment =
    options.enrichment &&
    (await loadEnrichment(options.enrichment.inputDir, english, options.enrichment.fixture));
  const artifacts = new Map<string, string>();
  for (const { code, file, spells } of datasets) {
    if (enrichment) {
      const schema = localizedSrdMechanicsSchema(code);
      for (const spell of spells) {
        spell.mechanics = schema.parse(enrichment.mechanicsById.get(spell.id));
      }
    }
    artifacts.set(path.join(options.outputDir, file), JSON.stringify(spells));
  }
  artifacts.set(
    path.join(options.outputDir, "spell-languages.json"),
    JSON.stringify(manifest, null, 2),
  );
  if (enrichment && options.enrichment) {
    artifacts.set(options.enrichment.reportFile, JSON.stringify(enrichment.report, null, 2) + "\n");
    if (enrichment.candidateAudit) log(JSON.stringify(enrichment.candidateAudit, null, 2));
  }
  if (options.check) {
    for (const [file, expected] of artifacts) {
      const actual = await readFile(file, "utf8");
      if (actual.replaceAll("\r\n", "\n") !== expected) {
        throw new Error(`Generated SRD artifact is stale: ${file}`);
      }
    }
    return { english, manifest };
  }
  await mkdir(options.outputDir, { recursive: true });
  for (const [file, content] of artifacts) await writeFile(file, content, "utf8");

  if (options.staticSourceDir) {
    for (const asset of options.staticAssets ?? []) {
      try {
        await copyFile(
          path.join(options.staticSourceDir, asset),
          path.join(options.outputDir, asset),
        );
      } catch {
        // Optional static assets only trigger PWA build warnings when absent.
      }
    }
  }

  return { english, manifest };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const fixture = args.find((arg) => arg.startsWith("--fixture="))?.slice("--fixture=".length);
  const enrichmentDir = path.join(rootDir, "data", "srd", "enrichment");
  const result = await buildSrdArtifacts({
    inputDir: path.join(rootDir, "data", "srd"),
    outputDir: path.join(rootDir, "src", "data"),
    staticSourceDir: path.join(rootDir, "public"),
    staticAssets: ["favicon.svg"],
    enrichment: {
      inputDir: enrichmentDir,
      reportFile: path.join(enrichmentDir, "report.json"),
      fixture,
    },
    check,
    log: (message) => console.log(message),
  });
  console.log(
    `normalize:srd complete — ${result.english.length} English spells, ${result.manifest.length} language(s).`,
  );
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((error: unknown) => {
    if (error instanceof SrdSourceError) {
      console.error(`normalize:srd failed: ${error.message}`);
    } else {
      console.error("normalize:srd failed:", error);
    }
    process.exitCode = 1;
  });
}
