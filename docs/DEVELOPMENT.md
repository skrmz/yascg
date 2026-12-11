# Development

Technical and maintenance documentation for YASCG. For product behavior and acceptance
criteria, see the [product specification](specs/MAIN-spec.md). For user help, backup guidance,
and printing settings, see the [README](../README.md).

## Documentation map

| Document                                                       | Owns                                                                                                                      |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [README](../README.md)                                         | Product overview, quick start, user help, printing settings, backup guidance, attribution                                 |
| [Product specification](specs/MAIN-spec.md)                    | Current behavioral contract and verification matrix                                                                       |
| **This guide**                                                 | Contributor setup, commands, module map, implementation details, debugging, tests                                         |
| [SRD data pipeline](srd-data-pipeline.md)                      | Raw source shape, normalization, translations, generated artifacts, migrations, subclass reconciliation, drift protection |
| [Short-description import guide](short-descriptions-import.md) | Artifact validation, SRD snapshot refresh, and reviewed JSON imports                                                      |
| [Cloudflare deployment guide](cloudflare-deployment-guide.md)  | Workers Static Assets configuration, Workers Builds, deployment operations, `compatibility_date`                          |
| [Custom spell import guide](custom-spell-import-guide.md)      | Custom-spell JSON format, examples, collisions, and legacy import compatibility                                                |
| [Official subclass catalog](subclasses.md)                     | Canonical official 2024 subclass list                                                                                     |
| [AGENTS.md](../AGENTS.md)                                      | Agent/contributor workflow, tests to run, review checklist, documentation ownership                                       |

## Toolchain and commands

Requires **Node.js 24 LTS (24.15 or newer)** and **pnpm v12+** with the unified **Vite+
(`vp`)** toolchain (Vite, Rolldown, Vitest, Oxlint, Oxfmt). Node.js 26 LTS also satisfies the
runtime requirements, but **24 is the project's intended major version**.

The repository root `.nvmrc` (containing `24`) is the source of truth for that version. Run
`fnm use`, or `nvm use` on macOS/Linux, from the repository root; nvm-windows does not read
`.nvmrc`, so select the version explicitly with `nvm use 24`. Cloudflare Workers Builds reads
`.nvmrc` directly, so no `NODE_VERSION` build variable is required.

`vp <name>` runs a built-in command, while `vp run <name>` runs a `package.json` script or a
`vite.config.ts` task; scripts cannot overwrite built-ins. Check `package.json` and
`vite.config.ts` before adding or invoking a command.

| Command                                 | Purpose                                                                 |
| --------------------------------------- | ----------------------------------------------------------------------- |
| `pnpm install` (or `vp install`)        | Install dependencies.                                                   |
| `pnpm run normalize:srd`                | Normalize `data/srd/` into the committed `src/data/` artifacts.         |
| `pnpm run backgrounds:prepare`          | Normalize card-background source images to JPEG; `--dry-run` reports.   |
| `pnpm run dev` (`vp dev`)               | Start the development server in the local Workers runtime.              |
| `pnpm run check` (`vp check`)           | Format, lint, and type-check.                                           |
| `pnpm run typecheck`                    | Run the pinned TypeScript compiler with `tsc --noEmit`.                 |
| `pnpm run test` (`vp test`)             | Run unit and integration tests.                                         |
| `pnpm run build`                        | Run `normalize:srd`, then `vp build`.                                   |
| `pnpm run preview` (`vp preview`)       | Preview the production build in the local Workers runtime.              |
| `pnpm run deploy`                       | Build, then `wrangler deploy` to Cloudflare Workers.                    |
| `pnpm exec wrangler deploy --dry-run`   | Validate the Wrangler configuration and build output without uploading. |
| `pnpm exec playwright install chromium` | Install the Chromium browser for E2E tests.                             |
| `pnpm run test:e2e`                     | Run the Playwright end-to-end tests.                                    |

Run `pnpm run check`, `pnpm run typecheck`, and `pnpm run test` after relevant changes. `vp check`
type-checks through Vite+'s tsrs; `pnpm run typecheck` runs the pinned TypeScript compiler
(`tsc --noEmit`) and is the gate for compiler or `tsconfig` regressions. Changing data processing
or application behavior also requires normalization and the affected E2E tests. The complete
review checklist is maintained in [AGENTS.md](../AGENTS.md).

### Version and build metadata

`package.json` is the sole application version source. Follow SemVer and use matching `vX.Y.Z`
annotated Git tags and GitHub Releases for explicit releases. `vite.config.ts` injects
`__APP_VERSION__` (the `package.json` version) and `__APP_COMMIT__` (the build commit) at build
time; `AboutDialog` displays both. The values are not runtime-editable or localized.

The commit is resolved in this priority order, using the first available value and truncating it
to seven characters: Workers Builds (`WORKERS_CI_COMMIT_SHA`), Pages (`CF_PAGES_COMMIT_SHA`),
GitHub Actions (`GITHUB_SHA`), other CI (`CI_COMMIT_SHA`), local Git (`git rev-parse HEAD`), then
`unknown`. Missing metadata never fails a build.

A normal commit or push does not bump the application version, so multiple deployments can
legitimately show the same SemVer version with different commits. The deployment trigger is a
push to the configured Cloudflare **production branch**. A pushed tag does not automatically deploy that tagged commit.

`pnpm version ... --no-git-tag-version` changes the version without automatically creating a Git
commit or tag. pnpm 12.11.2 is the project's version; Do not
set a permanent `gitTagVersion: false` unless explicitly desired.

**Release workflow (example: bump from `1.1.0` to `1.2.0`):**

1. From a clean, up-to-date release branch, run the appropriate SemVer bump:

   ```bash
   pnpm version minor --no-git-tag-version
   ```

   Use `patch` or `major` instead when appropriate. Replace `1.2.0` in subsequent commands with
   the actual version.

2. Validate the resulting release candidate:

   ```bash
   pnpm run check
   pnpm run test
   pnpm run build
   ```

3. Commit the version change, including the lockfile **if modified**:

   ```bash
   git add package.json
   git add pnpm-lock.yaml # only if it was modified
   git commit -m "chore(release): v1.2.0"
   ```

4. Create an **annotated** tag on the release commit and push both the production branch and the
   tag:

   ```bash
   git tag -a v1.2.0 -m "Release v1.2.0"
   git push origin main
   git push origin v1.2.0
   ```

   These explicit push commands work for the tag created above. `git push --follow-tags` is an
   optional alternative for pushing annotated tags reachable from the pushed commits, but it does
   not push lightweight tags; do not substitute a lightweight `git tag v1.2.0` with
   `--follow-tags`.

5. Verify that Cloudflare Workers Builds successfully deployed the **release commit** from the
   production-branch push. Then create/publish the GitHub Release for `v1.2.0` with release
   notes. The tag serves as a release reference; it is not a separate Cloudflare deployment
   trigger.

**Note:** If the repository uses a protected production branch and pull requests, apply the
release bump through the normal merge process, then create the annotated tag on the actual merged
commit that Cloudflare deployed. Do not tag a pre-merge commit if the merge changes its SHA.

Generated datasets under `src/data/` are committed build artifacts. Vite serves `src/data/` as
its `publicDir`; do not hand-edit generated SRD datasets or bypass normalization validation.

## Architecture

Paths are relative to the repository root.

- `src/domain/` — Zod schemas, types, limits, deck/baseline/status rules, ID rules, subclass
  registry, and import/export payload schemas (`payloads.ts`).
- `src/db/` — Dexie collection stores with compare-and-swap revisions, saved-snapshot revision tokens,
  deck-entry normalization, and advisory `BroadcastChannel` notifications.
- `src/services/data/` — manifest/dataset loading, language preference, search and filters, and
  deck reference resolution. The loader also fetches and validates the optional short-description
  sidecar per locale. A failed fetch produces an empty map.
- `src/domain/short-descriptions.ts` — runtime entry schema and canonical SRD ID rules.
- `src/markdown/` — safe `marked` token walker (raw HTML dropped except `<br>`, links as text;
  authored newlines render as line breaks), the shared
  `BlockNode` renderer including structured component-description markers, headings,
  blockquotes, and nested lists, and deterministic AST splitting/pagination.
- `src/cards/` — Classic and Compact card chrome plus hidden-card measurement, `document.fonts`
  gating, automatic fitting with continuation pagination and heading-orphan prevention, and
  optional single-card shrinking with a measured trailing ellipsis. Oversized Markdown tables are
  detected during hidden-card measurement and reported as blocking overflow. `design.ts` owns the design enum and
  normalization, `compact.ts` builds the pre-fit Compact presentation and notes, and
  `CompactCard.tsx` renders the Compact design.
- `src/components/details/` — card-preview-first details pane with header actions and
  on-demand spell details dialog.
- `src/components/PrivacyDialog.tsx` — bundled bilingual privacy policy dialog (see
  [Privacy and local data](#privacy-and-local-data)).
- `src/print/` — strict physical print CSS and 3x3 sheet rendering.
- `src/fonts.css` — self-hosted `@font-face` rules for every UI and card family, importing
  latin-subset WOFF2 files from `src/assets/fonts/`.
- `src/legal/config.ts` — legal controller identity and policy last-updated date.
- `src/io/` — unversioned JSON export/import with collision review and atomic commits.
- `src/pwa/` — service-worker registration and Cache Storage verification.
- `src/i18n.ts`, `src/locales/` — typed `react-i18next` configuration and EN/DE catalogs.
  `abbreviations-en.ts`/`abbreviations-de.ts` hold the raw per-locale abbreviation data and are
  wired into `en.ts`/`de.ts`; `abbreviations.ts` owns independent per-locale catalogs, generated
  inflection forms, eligibility, conflict validation, and per-locale exclusion sets;
  `abbreviation-types.ts` holds the shared definition shape, including `quantityPrefix` and
  `timeUnit` metadata, so locale modules never import the catalog runtime.
  `abbreviation-transform.ts` owns the user-triggered prose matcher, quantity-prefix handling, and
  Markdown protected-range scanner.
- `src/state/`, `src/components/`, `src/ui/` — application state and UI.

## Workspace and Library UI

Behavior is owned by [MAIN-spec §5](specs/MAIN-spec.md#5-workspace-and-library). Structural
choices:

- `workspace-layout.ts` owns the mode thresholds in MAIN-spec §5 and observes one workspace
  container with `ResizeObserver`. Only mode changes update layout state. It starts in Compact,
  measures before paint, and uses container measurement on window resize as the observer fallback.
  `AppShell` keeps panes mounted with `forceMount` and hides inactive panes, preserving local
  state and deck-name drafts. Compact and Split share Radix tab navigation. `ShowDetailsContext`
  passes explicit inspection intent and requested identity independently of the selected ID.
  It reveals Preview even when a user reselects the same spell. Successful Library Add updates
  selection without navigation, unless a newer explicit selection supersedes the pending Add.
  Library creation requests Preview explicitly after save. Hidden-pane focus moves to a visible
  pane after navigation or a mode change. `LibraryPane` restores its recorded list `scrollTop`
  when it becomes visible.
- `WorkspaceLayoutContext` chooses the Library filter tree and actions UI. The shell's mode is
  mirrored to the root element for shared screen-only touch sizing, including portaled dialogs
  and popovers. Wide coarse-pointer layouts use the same sizing variable. Header viewport
  classes remain independent of workspace layout.
- `LibraryFilters` renders the filter fields once per mode: `inline` in Wide and `sheet` in
  Compact/Split. Both variants use a primary group and Advanced disclosure. Derived options stay in
  `LibraryPane`; `filter-summary.ts` builds one removable chip per active filter group.
- `DialogContent` has a `sheet` variant that anchors to the bottom edge, scrolls only its body,
  and accounts for the visual-viewport keyboard inset (`--app-keyboard-inset`) and safe areas.
  The shell locks `html`/`body`/`#root` overflow and restores it in print.
  At short viewport heights, CSS lets the entire Deck scroll to keep the controls and rows
  reachable. Table retains its horizontal scroller for wide values.
- `PreviewFrame` scales only rendered screen cards using a transform inside a slot sized for
  the visual card bounds. It observes the padded preview content width; fitting, hidden
  measurement, and print renderers receive no scale input.
- One mounted `DeckPane` owns shared actions, rename/session state, dialogs, and the mounted
  List and Table bodies. Each mode hides the inactive body without remounting it.
  Wide Table spans both right columns. The shell keeps the existing presentation key and
  reads legacy `cards` as `list`. Table uses the same resolved entries as List and card
  printing. Sort controls and column headers write the same display preference. The active record's optional
  local lifecycle ID changes on replacement so other tabs can discard selection even when
  a loaded snapshot contains some of the same entry IDs. The ID is excluded from backups.
  Bulk removal uses the existing active-revision transaction with the confirmed entry IDs.
- `DetailsPane` suspends fit measurement while Preview is hidden. It owns Preview scale and
  mounts `CardAppearance` even without a resolved spell. The disclosure owns the controls
  and image dialogs, uses existing provider writers, and can receive focus from Deck or
  card print settings.
- Table-row inspection stays local to `DeckTable`. Library inspection during active Table uses
  shell-local identity and trigger state with the same `SpellDetailsDialog`. Both resolve live
  records and keep Table state. Explicit **Open Preview** chooses List and reveals Preview,
  suppressing dialog focus return to a hidden trigger. Closing incidental inspection restores
  its trigger or a visible search fallback. Source-context changes and collection replacement
  close stale dialogs. Language changes refresh resolved reader content.
- `src/test/setup.ts` provides `setWorkspaceWidth(width)` for controlled workspace observer
  notifications (wrap updates in `act`). Isolated pane tests provide `WorkspaceLayoutContext`.
  `e2e/workspace.spec.ts` covers container/viewport independence, responsive modes, preview
  invariants, coarse-pointer targets, and state preservation against Workers preview.

## Cloudflare Vite plugin integration

Deployment configuration and Workers Builds settings are owned by the
[Cloudflare deployment guide](cloudflare-deployment-guide.md). Keep these repository-specific
integration constraints in mind:

- `vite.config.ts` registers `cloudflare()` after the React and Tailwind plugins. The plugin is
  intentionally omitted in Vitest's `test` mode because Vitest cannot attach a server to the
  extra Vite environments the plugin creates.
- `vp dev` and `vp preview` run through the Cloudflare plugin in the local `workerd` runtime, so
  routing, headers, and asset serving match production. `pnpm run test:e2e` uses this preview.
- `vp build` writes the client build plus the generated `dist/wrangler.json` and
  `.wrangler/deploy/config.json`; never edit `dist/` or `.wrangler/`.
- `wrangler.jsonc` remains the input configuration; do not set `assets.directory`, because the
  plugin fills it from the build output.
- No server API, backend runtime, or secrets may be introduced.

## Deck persistence and migration

Product semantics for statuses, Save/Save As/Open, dirty state, import, Clear entries, repair,
and language switching are owned by [MAIN-spec §7](specs/MAIN-spec.md#7-active-and-saved-decks).
This section maps those contracts to the implementation.

- `getDeckStatus` (`src/domain/deck.ts`) derives the four-state status from association and dirty
  state; inconsistent persisted combinations are errors rather than statuses.
- The active deck is a Dexie singleton whose `revision` is the active CAS token. An associated
  deck stores `savedDeckId` and a non-null `baseline`; an unassociated deck omits the
  `savedDeckId` property entirely and stores `baseline: null`. Do not serialize
  `savedDeckId: undefined`. Each saved snapshot has its own `revision` (starting at `1`); the
  active baseline records the observed `savedRevision`. `updatedAt` is display-only.
- `mutateActiveDeck` (`src/db/active-deck.ts`) performs active-only edits with an expected
  revision. `saveNewDeck`, `saveAssociatedDeck`, `loadSavedDeck`, `deleteSavedDeck`,
  `newActiveDeck`, and `renameActiveDeck` (`src/db/saved-decks.ts`) implement the lifecycle
  operations. Associated Save and Delete verify both the expected active revision and
  `baseline.savedRevision` inside the same transaction. Missing or stale snapshots raise
  `SavedDeckConflictError`; the deck pane routes that to Save As/Open recovery.
- `DeckPane` owns the inline name edit session (tied to the active revision) and flushes pending
  edits before Save/Save As/Open/New deck/import/Clear. Inline rename staleness returns a
  non-destructive stale outcome and must not open the global cross-tab conflict dialog.
- `SaveAsDialog` and `OpenDeckDialog` perform their own validation/confirmation through provider
  actions; the deck actions menu holds Save As, New deck, deck import/export, and Clear entries.
  A saved-snapshot Save conflict offers Save As or Open.
- In `src/db/database.ts`, `version(4)` normalizes saved-deck revisions below
  `1` to `1`, and sets `baseline.savedRevision` only when the stored baseline name and ordered
  deduplicated entries exactly match the associated saved snapshot. Unverifiable associations
  keep the token absent (no fabricated token, association preserved, no active revision bump);
  Save then blocks until the user opens the snapshot or uses Save As. `version(5)` promotes stored
  `auto-shrink` entries (including baselines and saved snapshots) to `auto`, the automatic mode,
  and bumps the active revision when the active deck changed.
  `version(9)` retires `multi-card` by rewriting active, baseline, and saved-snapshot entries
  to `auto`. It bumps the active revision when its entries or baseline change and preserves
  saved revision tokens.
- Cross-tab notifications (`src/db/notifications.ts`) are advisory. Revision checks inside
  transactions are authoritative; a conflict keeps the user's uncommitted intent available and
  routes to the Reload Latest/Cancel or Save As/Open recovery described in the specification.
- **Editable SRD copies:** `createCustomSpellCopy` (`src/db/custom-spells.ts`) deep-clones a
  resolved spell, replaces identity, drops `sourceLabel`/`overridden`, and validates through
  `spellSchema`. `replaceEntryWithSpell` (`src/db/active-deck.ts`) is the pure replacement
  mutator; it compares `{name, savedDeckId}`, verifies the entry is still the expected SRD spell,
  rejects duplicates, and delegates to `repairEntry` to preserve `entryId`, position, and
  `fitMode`. `AppProvider.replaceDeckEntryWithCopy` runs it through `runDeckMutation` with an
  explicit `expectedRevision` and `handleConflict: "return"`, so a local conflict returns a
  structured outcome instead of opening the global dialog. `DetailsPane` captures the deck
  revision and identity when opening the copy editor, keeps the captured flow in a ref for
  `onSaved`, and renders the confirmation outside the empty-selection branch.
  `CustomSpellForm` gains `editableCopy`, `onSaved`, and `selectOnSave`; it saves from the
  existing record, preserves unexposed component fields, and uses `LIMITS.FREETEXT_MAX` for
  authoring so copied SRD metadata over 120 characters stays editable.

### Complete backup and restore

- `src/db/collection-state.ts` reads the collection and its generation in a single read
  transaction. The workspace binds mutation callbacks to that generation and discards open
  mutation dialogs and drafts when it observes a replacement. IndexedDB checks the generation
  before each mutation. Successful collection writes rotate a separate review change token in
  the same transaction.
- `src/io/complete-backup.ts` owns the versioned JSON contract and the restore review. The wire format
  encodes an explicitly stored `undefined` optional property as JSON `null`, and leaves
  absent properties absent. Confirmation compares the reviewed change token and atomically
  replaces all collection stores, the selected personal image ID, and both tokens.
- Inherited mechanics use the localized snapshot schema from `src/domain/srd-mechanics.ts`.
  `CustomSpellForm` tracks trusted patches alongside the visible draft and restores them
  through the existing Undo stack. The confirmed save removes mechanics and updates the spell
  in the same transaction. The database checks the expected custom record for these edits.
- Database upgrades 6 and 7 move existing records to guarded stores and reserve the old store
  names with incompatible key paths. Older Dexie clients can reopen with a versionless
  connection, so the old store names must stay isolated from the current collection.
- The backup integration tests exercise file validation, round-trip fidelity, transaction
  rollback, and all mutation entry points. The browser tests exercise offline and cross-tab
  restore. See the [product specification](specs/MAIN-spec.md#complete-backup-and-restore).

## Import and export routing

The authoritative format semantics are in
[MAIN-spec §8](specs/MAIN-spec.md#8-json-import-and-export); the user-facing custom format is
in the [custom spell import guide](custom-spell-import-guide.md). Implementation structure:

- `src/domain/payloads.ts` — strict wire schemas, payload types, and `deckEntryToExport`.
- `src/io/export.ts` — payload builders plus `downloadText` (raw text) and `downloadJson`
  (pretty-printed payload) download helpers.
- `src/io/import-deck.ts`, `src/io/import-custom.ts` — full-payload validation, collision
  analysis, ID remapping, legacy record warnings, and atomic commit paths.
- `src/components/import-export/DeckImportExportDialog.tsx` — deck import/export dialog.
- `src/components/import-export/CustomSpellImportExportDialog.tsx` — custom-spell dialog,
  triggered from `LibraryPane` by **Custom spell import/export** (next to **Create custom
  spell** on desktop, in the **Library actions** menu on narrow screens).
- `src/components/CustomSpellsGuideDialog.tsx` renders the bundled Markdown guides and adds
  icon-only copy controls to every code block plus a download control for the complete example.
  The example downloads its literal code-block text through `downloadText`, so the file matches
  what the user copies and remains directly importable.
- Both dialogs share presentation helpers in `components/import-export/shared.tsx` but keep
  separate analysis, validation, and commit paths.
- `src/domain/component-notes.ts` defines note validation, read-time overlays, and shared
  legacy migration for the Dexie upgrade and complete-backup restore. Note edits go through
  the active deck compare-and-swap transaction. The database upgrade moves metadata to
  `collectionMetadataWithNotes` and uses the guarded old key path to abort older writes.

## Localization

The interface is localized with `react-i18next` in English and German. The locale follows the
selected spell-data language; `toUiLocale` maps `de` to German and every other code to English,
so manifest languages without a UI catalog keep their spell data and use the English UI.
Product-level switching and confirmation behavior is owned by
[MAIN-spec §5](specs/MAIN-spec.md#5-workspace-and-library) and
[§7](specs/MAIN-spec.md#7-active-and-saved-decks).

- Catalogs are TypeScript modules under `src/locales/` (`en.ts`, `de.ts`) so no
  `resolveJsonModule` is needed. The raw abbreviation data lives in `abbreviations-en.ts` and
  `abbreviations-de.ts` and is imported by those catalogs. `de` is checked for UI-string key parity
  via `satisfies Translations`; the abbreviation blocks are excluded from that deep shape and use
  the independent `AbbreviationDefinition` shape instead. Use complete sentences, interpolation, and
  `_one`/`_other` plural keys rather than concatenating translated fragments.
- School/class names, component letters, damage-type names, and subclass labels are localized at
  presentation time via `src/locales/labels.ts`; unknown values fall back to the raw stored
  value or English name. Bundled and generated SRD datasets (`src/data/**`) are never modified,
  and canonical mechanics, filter values, paper identifiers, and persisted data stay unchanged.
- Runtime notices and errors are stored as typed descriptors from `src/locales/messages.ts` and
  translated only at render time. Unexpected exception text is logged to the console and
  replaced with a generic localized message. Import validation may expose deliberately selected
  field paths and constraints within localized framing, but never raw exception text.
- The initial locale is seeded synchronously from the stored preference
  (`spellCards.language`) before first paint. Without a stored preference, the browser's
  preferred language selects `de` or `en`; unsupported browser languages use `en`
  (`detectBrowserLanguage` in `src/services/data/language.ts`). Initial data loading,
  unsupported preferences, retry, and interactive switches keep the last committed language
  until a new dataset is ready.
  `document.documentElement.lang` follows the resolved UI locale (`applyDocumentLanguage` in
  `src/i18n.ts`).
- Bundled, unmodified SRD content carries its actual dataset language via
  `resolveContentLanguage`; custom spells and imported content can mix author
  languages and therefore omit a content `lang`. Card fitting re-measures on locale change, so
  switching languages never leaves stale measurements.
- Custom-spell abbreviation is user-triggered in `CustomSpellForm`. `session.language` captures the
  matching locale when the editor opens; `abbreviationCatalog` returns only `en`/`de` and prose
  never falls back to English. `transformAbbreviationText` applies the per-locale eligible matcher
  over each definition's generated surfaces (base `full`, configured `suffixes`, and explicit
  `forms`) with longest-surface precedence, locale-aware case folding, Unicode boundaries, and a
  single pass. A `quantityPrefix` definition matches only before a numeric quantity; a following
  `timeUnit` is consumed and compacted into its short form, while other units remain for the normal
  pass. The scanner protects code, HTML, URLs/emails, reference definitions, images, link
  destinations/identifiers, escapes, and delimiters. The form
  transforms only its exposed draft fields, snapshots only changed values into a session LIFO undo
  stack, exposes a polite status region, and logs skipped excluded matches only in development.
  Plain URLs are protected in
  metadata and component-description fields.

Intentional exclusions: the YASCG product name, exact SRD legal attribution (rendered with
`lang="en"`), manifest language endonyms, dataset-authored spell names and content, user-entered
or persisted names/content, export filenames and identifiers, paper product names (US Letter /
ISO A4), and technical diagnostics that are logged but not shown.

## Privacy and local data

The in-app Privacy Policy is opened from the header menu and rendered by
`src/components/PrivacyDialog.tsx` from `docs/legal/privacy-policy.md` and
`docs/legal/privacy-policy.de.md` (`?raw` imports). German is authoritative; English is a translation.
`parseMarkdown(..., { links: "anchor" })` and `BlockList` provide the same safe rendering as the
custom-spells guide. `{{controllerName}}`, `{{controllerEmail}}`, and `{{lastUpdated}}` are
replaced from `src/legal/config.ts`; the controller name and email are configured there, while a
postal address is still missing and remains an optional documentation TODO.

Storage inventory and verified network behavior are documented in
[privacy-and-legal.md](legal/privacy-and-legal.md). In short: Dexie/IndexedDB holds user content,
`localStorage` holds `spellCards.language`, and Cache Storage holds only app assets and bundled
datasets. Existing deletion mechanisms are unchanged and no bulk deletion exists. Do not add
bulk-delete/reset behavior or change storage keys/schema as part of privacy work. The privacy E2E
coverage is in `e2e/privacy.spec.ts`.

## Cards, printing, and offline

Product geometry, typography, pagination, print omission, and offline guarantees are owned by
the [product specification](specs/MAIN-spec.md#9-card-layout-and-text-fitting); user print
settings are in the [README](../README.md#printing). Implementation details:

- `src/cards/fit.tsx` measures actual rendered heights in a hidden fixed-size card, caches by
  content/language/fit mode/design, and implements automatic fitting with continuation pagination
  and optional single-card shrinking.
  Measurement runs only on content/style changes, never on every scroll event. A missing measured
  body element throws so preview and print surface a fit error instead of a false fit. Compact
  continuation fitting repaginates once with the pagination line reserved when the first pass
  produces multiple cards, so the measured first card matches preview/print above the footer.
- `src/cards/design.ts` owns `CardDesign` and `DEFAULT_CARD_DESIGN`. `AppProvider` exposes
  in-memory `cardDesign`/`setCardDesign`; the Deck pane selector is the only writer, and nothing
  is persisted.
- `src/cards/backgrounds.ts` owns `CardBackground` (a file-name string), build-time
  discovery of JPG and JPEG files in `src/assets/images/card-backgrounds/`,
  `CARD_BACKGROUNDS` option objects, `DEFAULT_CARD_BACKGROUND`, label truncation, URL/style
  helpers, normalization, and `loadCardBackground`. `src/cards/personal-backgrounds.ts` prepares
  personal JPEGs locally. The collection snapshot resolves the saved image ID to a data URL for
  preview and print. `CardView` applies
  `data-card-background` plus the `--card-background-image` custom property, `PrintDialog` awaits
  `loadCardBackground` before `window.print()`, and backgrounds are excluded from fit inputs, the
  hidden measurement card, and cache keys. A development file add/remove reloads through Vite's
  glob watcher; production requires a rebuild. `scripts/prepare-card-backgrounds.ts`
  (`pnpm run backgrounds:prepare`, `--dry-run`) uses the same framing and limits as personal
  uploads via `src/cards/background-contract.ts`. The script also accepts AVIF and uses
  progressive mozjpeg for smaller precache assets. It treats untagged RGB JPEGs as sRGB and
  processes embedded ICC profiles during conversion, emitting untagged sRGB JPEGs. It preserves
  conforming JPEGs and their filenames, and writes converted sources to sibling JPGs without
  overwriting an existing destination. If a sibling JPG already exists, the script skips it only when it
  matches the proposed output byte for byte. To compare a new conversion with an existing
  asset, copy the source to a separate directory and pass `--input-dir`. Use `--dry-run` to
  audit the bundled assets. The build does not invoke the converter. Workbox precaches the
  bundled JPEGs, and the offline E2E asserts every discovered option by its resolved,
  fingerprinted URL.
- `src/cards/compact.ts` runs `buildCompactPresentation` before fitting. It parses casting-time
  bases/qualifiers and duration carets, attaches notes only for the conservative
  one-field/one-paragraph caret case or an absent inline qualifier, numbers notes in metadata
  order, and prepends one atomic notes block. Its casting-time parser accepts full forms and the
  authored short forms `A`, `BA`/`B`, `R`, `MIN`/`HR`, `min`, and `Std.` (with a Unicode boundary
  after the unit token); rendering never invokes the abbreviation transformer. Compact fit blocks
  are both the measured and printed blocks. `src/cards/fingerprint.ts` keys the cache with design,
  content fingerprint (including component notes), and that block fingerprint.
- `src/locales/abbreviations.ts` maps schools, core classes, and V/S/M components to shared catalog
  semantic IDs; `.short` is display text and `.full` is the accessible/tooltip/legend text. It
  builds each locale catalog from that locale's own definitions in `abbreviations-en.ts` /
  `abbreviations-de.ts`, generates configured inflection surfaces, rejects ambiguous normalized
  surfaces with differing shorts, and exposes `abbreviationCatalog`, `isAbbreviationEligible`, and
  the per-locale exclusion sets used by the manual prose transformer. `docs/abbreviations.md`
  remains the parity source for the per-locale documentation test, never a runtime parser.
- `src/cards/fonts.ts` explicitly requests and checks every card face/weight before measurement
  and `window.print()`; `src/fonts.css` self-hosts all UI and card families as WOFF2 assets.
- `src/print/PrintSheet.tsx` builds the 3x3 sheets and `src/print/print.css` owns the physical
  `@page`, grid, Classic, and Compact card CSS. Tooltip and dialog portals are excluded in print.
- `DeckTable` resolves localized headings once for the on-screen table and `TablePrintDialog`.
  The dialog derives the legend from those headings and measures all matching rows at the
  chosen paper size. Its paper geometry and page boundaries also drive print output. See the
  [table printing requirements](specs/MAIN-spec.md#table-printing).
  `src/print/document-title.ts` derives the print-to-PDF document title from the active deck name
  with a dated fallback, and `PrintDialog` restores the application title after `afterprint`.
- `src/pwa/register.ts` verifies that the shell, manifest, every bundled dataset, and at least
  one local font are present in Cache Storage before the UI claims offline readiness. It uses a
  `prompt` update flow and never infers readiness from service-worker registration alone.
- `src/components/OfflineStatus.tsx` renders the offline state as an icon-only control with a
  tooltip that also opens on tap via the `touchable` option of `src/ui/Tooltip.tsx`. It hides the
  icon when ready and keeps a visually hidden `role="status"` live region so readiness changes
  remain announced to assistive technology.
- Application data lives in the Dexie tables declared in `src/db/database.ts`; the language
  preference lives in `localStorage` under `spellCards.language`.
- To debug offline behavior, build and preview through the Workers runtime, then inspect Cache
  Storage, the service worker, and IndexedDB in DevTools. A new build publishes new hashed
  assets and prompts before reloading.

## SRD data integration

The [SRD data pipeline](srd-data-pipeline.md) is authoritative for raw source shape,
normalization, translations, generated artifacts, migrations, subclass reconciliation, and
drift protection. Day-to-day integration points:

- Run `pnpm run normalize:srd` after changing `data/srd/`; `pnpm run build` runs it first.
- Generated outputs are `src/data/spells.srd.json`, `src/data/spells.srd.<lang>.json`, and
  `src/data/spell-languages.json`. They are committed but must never be edited by hand.
- `src/test/srd-dataset.test.ts` normalizes the checked-in sources and compares them with the
  committed datasets read from the Git object store, so a local build cannot mask drift.
- Code entry points are `scripts/normalize-srd.ts`, `scripts/srd/`, and the runtime loaders in
  `src/services/data/load.ts`. Do not add language-specific adapters or weaken the raw schema;
  unsupported source structures fail the build with a filename and, when available, the
  offending spell index.

## Short-description integration

The editable-copy flow in DetailsPane passes the original canonical ID and captured editor language
for candidate lookup. The provider loads each locale map asynchronously after committing its dataset
and clears the maps on data-cache recovery. Production builds serve the committed sidecars from
Vite's public directory and include both files in the Workbox JSON precache. See the
[import guide](short-descriptions-import.md) for maintenance and verification.

## Local verification

```powershell
pnpm install
pnpm run check
pnpm run typecheck
pnpm run test
pnpm run normalize:srd
pnpm run build
pnpm exec wrangler deploy --dry-run
pnpm run preview
pnpm exec playwright install chromium
pnpm run test:e2e
```

- Unit/integration tests run under Vitest with `jsdom` and `fake-indexeddb`; the Cloudflare
  plugin is excluded in `test` mode.
- E2E tests run with Playwright against `pnpm run preview`, which serves the Workers-runtime
  build.
- Print checks should use the print preview and a 100%-scale PDF test sheet. Chromium is the
  verified browser to date; Firefox and Safari are validation targets, not yet verified.
- When adding a language or changing generated data, clear the service-worker cache or hard
  refresh after rebuilding so the preview does not serve stale assets.

For manual table checks, use a deck with more than ten entries, including a long custom
description and an unavailable reference. On desktop and at 200% zoom, use the keyboard to
switch views, filter, select across pages, and open and close details and the removal dialog.
With a screen reader, verify the table headers, sort status, matching count, mixed checkbox,
hidden selection count, and dialog focus. In a narrow window, check the compact layout and
the keyboard-scrollable **Full table**. Change the active deck in a second tab during removal
confirmation. In the table print preview, enable Description and compare a 100%-scale PDF to
the page boundaries, repeated headings, and continued rows. Repeat in both orientations, then
open card printing and verify the original deck order.

## Limitations

User-facing limitations (SRD-only content, per-deck component notes, no accounts/sync/PDF/card backs,
and print variability) are documented in the [README](../README.md#limitations). Product scope
exclusions are in [MAIN-spec §1](specs/MAIN-spec.md#1-purpose-and-scope).
