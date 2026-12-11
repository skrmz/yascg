# SRD Data Pipeline & Normalization

This document is the authoritative reference for the raw SRD source shape, normalization and translation procedure, generated artifacts, adapters, one-time migrations, subclass reconciliation, and drift protection. Product behavior is specified in [MAIN-spec.md](specs/MAIN-spec.md); day-to-day commands and code locations are in [DEVELOPMENT.md](DEVELOPMENT.md).

> **Generated artifacts are committed but never edited by hand.** `pnpm run normalize:srd` writes `src/data/spells.srd.json`, `src/data/spells.srd.<lang>.json`, and `src/data/spell-languages.json`. `src/data/` is Vite's `publicDir`; these files are reviewed build outputs, not authoring sources. Change `data/srd/` and regenerate instead. Never bypass normalization validation.
>
> **Current bundled scope:** 339 English spells; German covers the same 339. Subclass assignments are populated for 204 spells with 698 assignments in each language. The committed reconciliation report is `data/reference/subclass-reconciliation.json`; the official catalog is [subclasses.md](subclasses.md).

**Pipeline invariants (apply to every SRD change):**

- Preserve stable SRD spell IDs (`srd-<index>`), canonical mechanics, and translation consistency across languages (§3).
- Never hand-edit generated datasets or bypass normalization validation (see above; §3.A).
- Keep raw sources in the canonical source shape, migrate legacy files with `pnpm exec tsx scripts/migrate-srd-source-format.ts --apply`, populate `subclasses` only through `scripts/migrate-srd-subclasses.ts`, and keep non-dataset reference material in `data/reference/` (§2.C, §2.F, §2.G).
- Keep localization presentation-only: add UI terminology to `src/locales/` (never to generated datasets or canonical enums); the UI locale follows the spell data language (§2.E).

---

### 1. How Spells Are Loaded from JSON Files

The spell loading process is divided into two distinct phases: **Build/Normalization Time** (converting raw data to static public artifacts) and **Runtime Application Loading** (fetching, validating, and hydrating the app state).

#### A. Build-Time Generation & Serving
1. **Raw Input Files:** 
   Raw SRD spells reside in `data/srd/` as `srd-spells-2024.json` (canonical English) and `srd-spells-2024_<LANG>.json` (translated inputs, e.g., German `de`).
2. **Normalization Script (`scripts/normalize-srd.ts`):** 
   - Discovers inputs and normalizes them through the shared adapter (`srd/shared-translation.ts` → `srd/english.ts`).
   - Normalizes text, maps classes/components, and verifies integrity.
   - Writes generated JSON files exclusively to `src/data/`:
     - `spell-languages.json` (manifest containing available language codes, display names, and dataset paths).
     - `spells.srd.json` (canonical English dataset).
     - `spells.srd.<lang>.json` (per-language normalized datasets).
3. **Static Asset Serving:** 
   Vite is configured with `publicDir: "src/data"`. These files are served as static root assets (e.g., `/spell-languages.json`, `/spells.srd.de.json`) and copied into the `dist/` root on build.
4. **PWA Pre-caching:** 
   `vite-plugin-pwa` precaches the manifest and all language datasets. Once verified in Cache Storage, the app can load them completely offline without network requests.

#### B. Runtime Loading in the App
The runtime data pipeline is managed by services in `src/services/data/`:

1. **Manifest & Language Resolution (`src/services/data/language.ts`):**
   - The app fetches `/spell-languages.json`.
   - It reads the user’s preferred language from `localStorage` (`spellCards.language`).
   - If the stored code exists in the manifest, it selects that language; otherwise, it falls back cleanly to English (`en`).
2. **Dataset Fetching & Validation (`src/services/data/load.ts`):**
   - The app fetches the dataset for the selected language (e.g., `/spells.srd.json` or `/spells.srd.de.json`).
   - The JSON data is parsed and validated against the runtime `Spell` Zod schema to ensure shape safety.
   - Validated datasets are cached in memory so switching views or re-rendering doesn't re-trigger fetches.
3. **Overrides, Custom Spells & Search:**
   - Per-locale SRD component overrides (`srdSpellOverrides`) are applied to the loaded dataset at read time (`applySrdOverrides`); the cached dataset itself is never mutated.
   - The resulting selected-language spells are combined in-memory with user-authored spells loaded from IndexedDB (`Dexie` `customSpells` table) to form `librarySpells`.
   - Library search is a case- and accent-insensitive **substring match on spell names only** (`searchSpells`). Filters run separately (`filterSpells`), and results are sorted by localized name with the spell ID as tie-breaker using `Intl.Collator` (`sortSpells`). There is no fuzzy matching and no prebuilt search index.
4. **Deck Resolution & Missing/Unavailable Detection:**
   - Active deck entries store spell IDs. When loading a deck, the app matches each entry against the currently loaded language dataset.
   - If a spell exists in English/canonical SRD but is absent in a partial translation, the app marks it as *translation-unavailable* (omitting it from print preview without deleting it from the deck), rather than crashing or showing English text under a non-English tag.
   - A custom reference with no matching record, or an SRD ID absent from both the selected and English datasets, resolves as *missing* so it can be repaired.

---

### 2. Raw SRD Input Data Specification (`pnpm run normalize:srd`)

The normalizer reads two kinds of raw input from `data/srd/`:

- `srd-spells-2024.json` — mandatory canonical English source (canonical source shape).
- `srd-spells-2024_<LANG>.json` — optional translation sources (same canonical source shape).

Reference material that is not an input dataset (for example `srd-spells-2024_extended-props.json`) must live in `data/reference/`: every `srd-spells-2024*` JSON file in `data/srd/` is treated as an input, and an unrecognized name fails discovery instead of being ignored.

Every raw file is a **JSON array of spell entries** (never a wrapper object such as `{ "spells": [...] }`). Each entry is validated at the raw level and then normalized into the internal `Spell` domain shape before the mechanics cross-check runs.

#### A. Expected top-level structure

- The top level must be an array; a non-array file fails the build with `top-level JSON must be an array of spells`.
- Each element must be an object with a string `index`. Duplicate `index`/`id` values within a file fail the build.

#### B. Raw fields consumed per entry

| Raw field                        | Type               | Requirement                                         | Normalized into                                             |
| -------------------------------- | ------------------ | --------------------------------------------------- | ----------------------------------------------------------- |
| `index`                          | string             | required; upstream slug                             | `id: "srd-<index>"`                                         |
| `name`                           | string             | required                                            | `name` (translated text preserved)                          |
| `level`                          | integer 0–9        | required                                            | `level`                                                     |
| `school`                         | string             | required; canonical English name (e.g. `Evocation`) | `school` (canonical `SpellSchool`)                          |
| `classes[]`                      | string[]           | required; canonical English class names             | `classes` (canonical `CoreClass[]`) — see shape rules below |
| `subclasses[]`                   | string[]           | optional; `"<Class>: <Subclass>"` (unique)          | `subclasses` (canonical identifiers, omitted when absent)   |
| `casting_time`                   | string             | required                                            | `castingTime` (translated text preserved)                   |
| `range`                          | string             | required; must not contain `component`/`komponente` | `range` (translated text preserved)                         |
| `components`                     | string[]           | required; at least one letter                       | `components.verbal` / `somatic` / `material`                |
| `material`                       | string             | optional                                            | `components.materialDescription` when `M` is present        |
| `duration`                       | string             | required                                            | `duration` (translated text preserved)                      |
| `concentration`                  | boolean            | required (missing coerces to `false`)               | `concentration`                                             |
| `ritual`                         | boolean            | required (missing coerces to `false`)               | `ritual`                                                    |
| `description`                    | string \| string[] | optional (missing → `[""]`)                         | `description`                                               |
| `higher_level` / `higher_levels` | string \| string[] | optional                                            | `higherLevels`                                              |
| `damage.damage_type`             | string             | optional; canonical lowercase slug (e.g. `acid`)    | `damageTypes: [<slug>]`                                     |

`url` is not read by normalization and was removed from the committed raw sources by the one-time migration. `damage.damage_at_slot_level` (89 entries) and `attack_type` (21 entries) are retained **verbatim** in the raw sources as source metadata; they are intentionally ignored by normalization and are not part of the normalized `Spell` schema. Any other unread property is ignored rather than rejected.

Note: raw inputs do **not** supply `savingThrow`. It is never read from SRD sources, so a translation can only be cross-checked on `savingThrow` when it (unusually) declares one.

#### C. Component letters, class and subclass identifiers

Every raw source — English and translations alike — uses the same **canonical shape**, handled by `scripts/srd/shared-translation.ts` → `normalizeEnglish`:

- component letters are `V` (verbal), `S` (somatic), `M` (material); at least one is required;
- `school` is a canonical English school name validated against `SPELL_SCHOOLS` (case-insensitive lookup, canonical value emitted);
- `classes[]` are canonical English `CORE_CLASSES` names (unknown names and duplicates fail);
- `damage.damage_type` is a canonical lowercase slug validated against the single `DAMAGE_TYPES` vocabulary in `src/domain/spells.ts`;
- `subclasses[]` (optional) are `"<ClassName>: <SubclassName>"` strings with exactly one `": "` separator. The parent class must be a canonical `CORE_CLASSES` name and is **independent of `classes`** (a spell may list `"Cleric: War Domain"` without Cleric in `classes`). Values are stored as canonical identifiers with no fixed subclass enumeration and no alias canonicalization; the raw adapter stays tolerant of non-catalog identifiers (reference-only subclasses, custom spells, imports). The bundled assignments were produced by the subclass reconciliation tool (§2.G): catalog subclasses use the 48 canonical identifiers from `docs/subclasses.md`, reference-only subclasses are preserved verbatim, and Artificer subclasses are excluded.

`isCanonicalSourceShape` probes this shape (string `index`, string `school`, string `classes[]`, `V`/`S`/`M` components). The legacy 5e-bits shape (object `school.index`, `classes[].index`, object `damage.damage_type`, top-level `url`) is detected and rejected with an actionable message pointing at `pnpm exec tsx scripts/migrate-srd-source-format.ts --apply`. Other structures fail with `unsupported translation source structure` rather than being skipped. Do not hand-edit raw sources into another shape; run the migration utility (§2.F) so its validation and round-trip checks apply.

#### D. Minimal representative raw example

```json
[
  {
    "index": "acid-splash",
    "name": "Acid Splash",
    "level": 0,
    "school": "Evocation",
    "classes": ["Sorcerer", "Wizard"],
    "casting_time": "Action",
    "range": "60 feet",
    "components": ["V", "S"],
    "duration": "Instantaneous",
    "concentration": false,
    "ritual": false,
    "description": "You hurl a bubble of acid...",
    "damage": { "damage_type": "acid" }
  }
]
```

#### E. Mechanics that must strictly match canonical English

Translation files may localize free text (`name`, `description`, `casting_time`, `range`, `duration`, `material`), but every language-independent mechanic is cross-validated against the normalized English spell by `scripts/srd/validate.ts`. Normalization fails — reporting the source filename and the offending index — when a translated entry:

- references an unknown canonical English ID (translations must reuse the canonical `index`);
- disagrees on `level`, `school`, `concentration`, `ritual`, or `source`;
- disagrees on component presence (`verbal`, `somatic`, `material`);
- disagrees on `classes` (compared as a set) or on `components.materialConsumed` **when the translated entry provides it**;
- provides `subclasses` that differ (as a set) from English; when the translation omits `subclasses` (and English has them), the English assignments are **inherited** into the normalized translation so localized datasets never silently lose subclass availability;
- provides `damageTypes` or `savingThrow` that differ from English.

`index`, `school`, `classes`, `subclasses`, and `damageType` identifiers are always mapped to canonical values, so both languages resolve to the same `srd-<index>` identity.

Canonical identifiers — including `damageType` (stored lowercased, e.g. `"fire"`) — are never translated in the data pipeline. Localized display labels (school names, class names, subclass names, component letters, and damage-type names) are applied only at render time by the `src/locales/` catalogs, with English used as the fallback for any value absent from the catalog; reference-only subclass identifiers fall back to their English subclass name. Add UI terminology to `src/locales/en.ts` and `src/locales/de.ts` (the latter checked with `satisfies Translations`); never edit generated datasets or canonical enums to change presentation. The UI locale follows the resolved spell data language (`toUiLocale` in `src/i18n.ts`), falling back to English when a language has no UI catalog.

#### F. Legacy source migration (one-time utility)

`scripts/migrate-srd-source-format.ts` converts the pre-refactoring 5e-bits shape (`school` object, `classes[]` objects, `damage.damage_type` object, top-level `url`) into the canonical shape. It is a temporary utility that may be deleted once no legacy sources remain.

```powershell
pnpm exec tsx scripts/migrate-srd-source-format.ts           # dry run (default): report only
pnpm exec tsx scripts/migrate-srd-source-format.ts --apply   # write the converted sources
```

- Options: `--input-dir <dir>` (default `data/srd`), `--files <a,b>` (default both datasets), `--report <path>`.
- Conversions: `school.index` → canonical English name, `classes[].index` → canonical class names (dedup-checked), `damage.damage_type.index` → canonical lowercase slug. `url` is removed; `damage.damage_at_slot_level` and `attack_type` are preserved verbatim; existing `subclasses` are validated as canonical identifiers; entry and property order are kept.
- Unknown or ambiguous mappings, malformed legacy entries and baseline mismatches abort with a filename + index diagnostic before anything is written.
- Self-validation: the converted sources are normalized in memory and must reproduce the committed `src/data/spells.srd*.json` datasets (translations are also cross-validated against English).
- `--apply` stages and verifies both outputs first, then replaces them atomically with a backup that is rolled back if a later replacement fails. Re-running on already-migrated files is a no-op, and output is deterministic (2-space indentation, LF, trailing newline).

#### G. Subclass reconciliation (one-time utility)

`scripts/migrate-srd-subclasses.ts` populates the optional raw `subclasses` field from `data/reference/srd-spells-2024_extended-props.json` (reference material, never an input dataset). It is a one-time utility and the only supported way to populate the bundled raw `subclasses` fields; do not hand-edit assignments.

```powershell
pnpm exec tsx scripts/migrate-srd-subclasses.ts                                   # dry run (default): report only
pnpm exec tsx scripts/migrate-srd-subclasses.ts --apply --report data/reference/subclass-reconciliation.json
```

- Options: `--input-dir <dir>` (default `data/srd`), `--reference <path>`, `--files <a,b>` (default both datasets), `--report <path>`, `--apply`.
- Reconciliation is explicit and deterministic: reference identifiers are mapped through an alias table to the 48 canonical catalog identifiers (`src/domain/subclasses.ts`, `docs/subclasses.md`), reference-only subclasses (parent class among the 12 `CORE_CLASSES`) are preserved verbatim, and subclasses whose parent class is not a core class (Artificer) are excluded and reported as `unsupported-parent-class`. There is no fuzzy matching; every unmatched spell name is reported.
- Spell matching is by trimmed name for English (the reference typo `Arance Hand` is aliased to `Arcane Hand`) and by canonical `index` for translations, whose names are localized. This keeps EN/DE subclass assignments identical.
- The tool inserts `subclasses` immediately after `classes`, sorts identifiers, omits empty lists, and preserves every other field and its order. Before writing it normalizes both sources in memory, validates the translation against English, and asserts that every field **except** `subclasses` still reproduces the committed `src/data/spells.srd*.json` datasets, that EN/DE assignments match, and that every identifier's parent class is canonical. `--apply` writes atomically with backup/rollback (`.migrate-tmp` / `.migrate-bak`); re-running is a no-op.
- The committed report `data/reference/subclass-reconciliation.json` records catalog coverage, the alias map, reference-only and excluded identifiers, unmatched names, dedup collisions (e.g. the 12 `Druid: Land (…)` variants collapsing onto `Druid: Circle of the Land`), and per-file population counts. The applied run populated 204 of 339 spells with 698 assignments in each of English and German; 48 catalog subclasses are official, reference-only identifiers are preserved, and Artificer identifiers are excluded.

---

### 3. The Role of "Canonical"

The term **canonical** operates across multiple layers as the bedrock for data integrity, drift detection, and multilingual synchronization:

#### A. Drift Protection (Regression Test, No Snapshot File)
- **Committed Golden Datasets:** The normalized English and German datasets in `src/data/` are committed and reviewed artifacts. The former `canonical-english.snapshot.json` was removed because it duplicated `src/data/spells.srd.json`.
- **Automatic Drift Gate:** `src/test/srd-dataset.test.ts` compares the original fields of both datasets with the Git baseline.
  The test reads the baseline through `git show HEAD:src/data/...` and fails if the baseline is unavailable.
  It also checks the 339-spell count, unique IDs, and subclass counts and assignments.
- **Intentional Updates:** Changing the SRD sources changes the raw file and the regenerated `src/data/spells.srd*.json` in the same review, and `git diff` plus the drift test keep the change explicit.

#### B. Canonical Source of Truth for Mechanics
- **Pinned inputs:** Pin canonical English and every translation input to reviewed commits or checked-in snapshots. Runtime language discovery never uses network APIs; a dataset, manifest, and precache release are built together.
- **Enforcing Rules Across Languages:** The English dataset is the canonical baseline for all game rules and mechanics. 
- **Mechanics Cross-Validation:** While translated files (`srd-spells-2024_<LANG>.json`) supply localized display text (spell names, descriptions, material descriptions), the normalization pipeline validates all gameplay mechanics (spell level, school, concentration, ritual, verbal/somatic/material component flags, saving throws, core classes, damage types, subclasses) against the canonical English spell, inheriting English `subclasses` when a translation omits them.
- **Fail-Fast Policy:** If a translation file introduces conflicting mechanics, an unknown canonical spell ID, or malformed/unrecognized required fields, normalization fails the build rather than silently accepting incorrect rules. Unread optional properties are ignored (see §2.B).

#### C. Canonical Stable IDs (`id: "srd-<index>"`)
- Spells are assigned deterministic, canonical IDs derived from the upstream English slug (e.g., `index: "acid-splash"` becomes `id: "srd-acid-splash"`). Treat these IDs as immutable: never renumber or re-derive them, because decks, overrides, and custom references persist by ID.
- These IDs are **identical across all languages**.
- This enables persistent decks and cross-language switching: a deck created in English still points to `srd-acid-splash` when switched to German (`srd-acid-splash` resolves to *Säurespritzer*), without mutating the deck entries or database records.

#### D. Canonical BCP 47 Locales
- Discovered translation filenames are parsed and canonicalized using standard BCP 47 tags via `Intl.getCanonicalLocales` (e.g., `pt-BR`, `de`), rejecting case-insensitive duplicate tags or malformed locale identifiers.
- There are no language-specific adapters: every source is normalized into the canonical English schema by the shared adapter, which restores canonical names/slugs while preserving localized free text.

#### Spell mechanics review

The [versioned review](../data/srd/enrichment/review.v1.json) owns the added mechanics and bilingual text. Each spell has an official heading and page. Corrections and additions have review reasons. The review counts rolls that the spell itself calls for. Ability checks, weapon attacks, and summoned creature rolls follow their own rules. [Official SRD 5.2.1 spell chapter](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf#page=107)

The normalizer reads the existing English and German sources and validates the translated spells. It checks the review for exact membership by name, level, and school. It joins the review to both datasets by canonical spell ID. Keeping the review separate preserves the original sources and leaves the existing translation and subclass validation in place.

The normalizer selects each dataset's text when it creates `mechanics`. German tags use German. English supplies the text for other tags until the review has their translations. Mechanical identifiers, formulas, and scaling stay the same across datasets. The loader accepts old cached spells without mechanics and converts old bilingual mechanics to the locale of the cached file.

Use `restriction` for effect or casting rules and `material.detail` for reviewed component information missing from the base material description. A material record can omit `consumed` when one boolean cannot describe all of its items. The reader and table print show supplementary material text with the base description. Effect uses reviewed scaling and effect restrictions.

| File | Role |
| --- | --- |
| `data/srd/srd-spells-2024.json` | Authoritative English base input |
| `data/srd/srd-spells-2024_de.json` | German base input, checked against English |
| `data/srd/enrichment/review.v1.json` | Authoritative mechanics input, including English and German text |
| `data/srd/enrichment/sources.json` | Source URLs, SHA-256 checksums, and attribution. Also holds the pinned Open5e commit and optional audit aliases. |
| `data/srd/enrichment/report.json` | Generated review counts, membership, reasons, source page citations, and unknown fields. It is not a build input. |
| `src/data/spells.srd.json`, `src/data/spells.srd.de.json`, `src/data/spell-languages.json` | Generated datasets and file index. The build publishes and precaches them. |

Run `pnpm run normalize:srd` to regenerate the datasets and report offline.
Run `pnpm run normalize:srd:check` to compare the expected files with those on disk.
The build publishes the generated app data. Source files, the review, and its report stay outside the published assets.

Open5e served as an auxiliary candidate source. The optional audit compares its attack, save, and material consumption fields with the official review. The previous extract held six fields per candidate and let that comparison run offline. The pinned original reproduces those rows, so standard normalization reads no Open5e candidate data. The source manifest preserves the original URL, checksum, attribution, and aliases.

If you already have the original fixture, run `pnpm run normalize:srd:check -- --fixture=<path>`. The audit checks its checksum and matches records by ID, explicit alias, or unique normalized name. It prints matches and candidate conflicts separately from the generated review report. The pinned audit reproduces 339 matches and 53 conflicts.

Open5e's modified MIT license covers its software and excludes third-party SRD content. The repository retains source references and credit for the candidate audit. The reviewed summaries derive from the official SRD, which uses CC BY 4.0. See the [README attribution](../README.md#attribution-and-licensing) and the [pinned Open5e license](https://github.com/open5e/open5e-api/blob/50dbe59810ddfeed79b74ee8b434f57202f09ef5/LICENSE.md).

---

### 4. Adding or Updating SRD Translations (German, French, Spanish, etc.)

Follow this standard procedure to introduce new languages or update existing translation datasets:

> **Removed legacy tooling:** `scripts/srd/german.ts`, `GERMAN_CLASS_BY_NAME`, the `de` adapter branch, `scripts/convert-german-srd.ts`, `src/test/german-conversion.test.ts`, the `convert:german-srd` npm script and `data/srd/canonical-english.snapshot.json` no longer exist. German now uses the shared adapter, and drift is guarded by `src/test/srd-dataset.test.ts`.

#### 1. Place and Name the Input File Correctly
Save the translation input directly inside `data/srd/` following the naming convention:

```text
data/srd/srd-spells-2024_<LANG>.json
```

Where `<LANG>` is a valid canonical **BCP 47 language tag** (e.g., `de` for German, `fr` for French, `es` for Spanish, `pt-BR` for Brazilian Portuguese).

Examples:
- German: `data/srd/srd-spells-2024_de.json`
- French: `data/srd/srd-spells-2024_fr.json`
- Spanish: `data/srd/srd-spells-2024_es.json`

*(Note: there is no canonical snapshot file any more — the former `canonical-english.snapshot.json` was removed in the source-format refactoring. Drift is guarded by `src/test/srd-dataset.test.ts` reading the committed datasets, so no snapshot files are needed or expected.)*

#### 2. Ensure Source Shape Compatibility
The normalization pipeline processes translation inputs through the shared adapter:
- **Canonical source shape:** English, German, and every future translation use the same shape (string `school`, string[] `classes`, optional `subclasses`, `V`/`S`/`M` components, string `damage.damage_type`), so `scripts/srd/shared-translation.ts` handles them with zero code changes.
- **Legacy files:** a 5e-bits-shaped file (object `school.index`, `classes[].index`, top-level `url`) is rejected with a message pointing at the migration tool (`pnpm exec tsx scripts/migrate-srd-source-format.ts --apply`; see §2.F).
- **Cross-Validation Rule:** Translated text (`name`, `description`, `materialDescription`) will be preserved, but **gameplay mechanics must match canonical English** (spell level, school, concentration, ritual, damage types, saving throws, core classes, subclasses). Any discrepancy or unknown spell index will intentionally fail the build.

#### 3. Run the Normalization Script
Run the build script in your terminal:

```powershell
pnpm run normalize:srd
```

This script will automatically:
- Discover all `data/srd/srd-spells-2024_<LANG>.json` files via BCP 47 tags.
- Cross-validate mechanics against English.
- Generate the normalized runtime dataset in `src/data/spells.srd.<lang>.json` (e.g., `src/data/spells.srd.de.json`).
- Rebuild `src/data/spell-languages.json` to include the language code, localized display name (via `Intl.DisplayNames`), and dataset URL.

#### 4. Launch and Refresh the Browser
1. Start your development server:
   ```powershell
   pnpm run dev
   ```
2. Because the application uses `vite-plugin-pwa` with aggressive offline precaching, your browser may still hold the previous service-worker cache. Perform a hard refresh (**Ctrl+F5** / **Cmd+Shift+R**) or open DevTools → **Application** → **Storage** → **Clear site data**.
3. The new language will now appear in the header's language dropdown selector.

---

### 5. Custom spell and deck import contracts

Custom spells are not SRD source files. Their user-facing JSON format, field constraints, examples, collision handling, and SRD override instructions are documented in the [Custom Spell JSON & Import Guide](custom-spell-import-guide.md). Deck import/export semantics are owned by [MAIN-spec.md §8](specs/MAIN-spec.md#8-json-import-and-export); runtime schemas live in `src/domain/payloads.ts`.

Implementation entry points, Dexie storage, and dialog routing are described in [DEVELOPMENT.md](DEVELOPMENT.md#import-and-export-routing).
