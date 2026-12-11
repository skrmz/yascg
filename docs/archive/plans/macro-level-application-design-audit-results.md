# Macro-level application design audit

**Verdict: incrementally restructure the interface.** Preserve the responsive library, spell preview and active-deck model. Give deck-table work its own adequate workspace, separate inspection from navigation, and make spell-reading and editing paths easier to predict. The evidence does not justify replacing the whole interface or introducing a mandatory wizard.

## Scope, method and evidence

Reviewed on 25 November 2026 against the local working tree at commit `486be24`, application package version 1.5.0. This is a comprehensive **Operate-mode** critique of application architecture and interaction design. Existing typography, colors, component styling, density, accessibility provisions and feedback were treated as the baseline, except where they affect navigation or workspace allocation.

**Manual critique-only review; Impeccable detector was not run.** The `impeccable-critique` skill and its bundled methodology guided the review. A supporting read-only source review ran independently of the browser exploration. Neither review consulted existing audit results or `docs/archive/`.

The session did not expose a dedicated Operate/computer-use browser tool. Instead, installed Playwright drove a real headless Chromium browser against `http://127.0.0.1:5173/`, with successive UI actions, DOM inspection and visual inspection of temporary screenshots. This was interactive browser exploration, not just a source or screenshot review, but it does not constitute hands-on physical-device testing. The application ran through the existing development server; a production build was not substituted or deployed.

A fresh nonpersistent browser context used English locale and disposable spells/decks. Existing browser profiles and user collections were not accessed. Backup export, review and restore used only that disposable collection. Temporary screenshots were inspection aids and are not persistent report artifacts. No application source, configuration or dependencies were edited; this requested report is the only intended new repository artifact.

Evidence labels throughout:

- **Observed:** reproduced through the rendered application during this review.
- **Source-supported:** verified in implementation or authoritative documentation; not necessarily exercised in every state.
- **Hypothesis:** an expected user consequence or proposed benefit requiring user validation.
- **Not verified:** a coverage limitation, not evidence of a defect.

### Exploration order and product context

The README established the product goal: browse an offline spell library, assemble one active deck, preserve named snapshots, customize cards and print. Initial browser exploration then followed visible controls without reading the detailed specification or implementation. Detailed documentation and source were consulted afterwards to discover conditional functionality and verify the emerging findings.

Authoritative context: [README](../README.md), [workspace and library contract](specs/MAIN-spec.md#5-workspace-and-library), [active and saved decks](specs/MAIN-spec.md#7-active-and-saved-decks), and [development guide](DEVELOPMENT.md). This report evaluates design choices against those contracts; it does not redefine them. Some recommendations deliberately change current specified behavior and would require a corresponding specification update if accepted.

### Browser coverage

| Surface or workflow | Actual coverage and result |
| --- | --- |
| Fresh desktop workspace | Empty library/preview/deck state; search, selection, direct Add and resulting preview/deck updates at 1440 × 1000. |
| Laptop | Selected spell and active deck at 1366 × 768; three panes remain present. |
| Tablet | 1024 × 768 and 768 × 1024; persistent library beside alternating Details/Deck, including populated Deck. These are viewport simulations with desktop pointer behavior. |
| Phone | 390 × 844; Library/Details/Deck navigation, filters sheet and advanced disclosure, library actions, preview, deck settings presentation, table list, Full table, Columns, Manage deck and custom editor. |
| Library recovery and bulk building | Search with no matches and Clear search and filters; query survives tab return; Append all for “wall” adds eight matching spells to an existing five-entry deck. |
| Full rules and authoring | Show details dialog; blank custom-spell submission exposes “Name is required”; created Audit Test Spell; created editable Light copy, abbreviated and undid it, saved and confirmed deck-entry replacement, then reopened ordinary editing. Inspected the restricted SRD Edit route. |
| Conditional short text | Apply short description was visible but unavailable for the English Light and Wish copies inspected. Enabled application/undo was not exercised. |
| Named decks | Save as Audit Deck, subsequent changed state, saved-deck picker and dirty-open replacement confirmation; cancelled replacement. Successful loading of the snapshot was not exercised. |
| Deck table | Four-entry table, ascending name sort and Apply table sort to deck; single-entry removal confirmation; 13-entry cross-page select-all and removal confirmation explicitly reporting three entries on other pages; removals cancelled. |
| Card printing | Four-spell dialog; settings help; Wish preview reports five physical cards at 8 pt; nine-card print selection after adding Wish; expanded individual continuation-card selection. Browser/OS printing was not invoked. |
| Table printing | Print preview with included columns, current sort, printable count, paper/orientation controls and rendered sheet. No physical output. |
| Transfers and backup | Opened deck and custom-spell import/export dialogs; inspected scope explanations and header backup menu; exported the disposable complete collection, reviewed it and committed its restore. Individual deck/custom-spell import commits were not exercised. |
| Language and help | Switched English → German → English; observed localized SRD names while custom Light retained authored English text. Opened Legend and print settings help. |
| Keyboard sample | Repeated Escape dismissal of dialogs and menus, focus movement from phone search via Tab. This was not a complete keyboard or screen-reader audit. |

## Overall impression and design specificity

The application is recognizably a spell-card production tool. Physical-size card previews, fit modes, continuation cards, deck order, print selection and a rules legend have direct product value. The restrained fantasy styling supports that purpose; replacing it with generic dashboard chrome would not address the architectural issues.

The basic left-to-right relationship is sound: find a spell, inspect it, add it to the working collection. The largest opportunity is to stop making that same allocation serve every task. A table of a deck needs a different amount of space and different supporting controls from the inspection of one physical card.

The current interface is usable in the exercised workflows. The critique found repeated, recoverable friction, not a demonstrated task-completion blocker. Claims that these issues cause abandonment, printing mistakes or user confusion remain hypotheses until tested with people.

## Architectural strengths worth preserving

1. **Fast assembly with visible context.** Wide mode keeps the library, selected card and deck together. Direct Add and Append all support both selective and bulk assembly. At tablet widths, retaining the library beside the selected work region avoids reducing everything to a phone layout. Search survived phone tab changes. The mounted-pane and scroll-restoration implementation supports deeper continuity across mode changes ([AppShell](../src/components/AppShell.tsx), [LibraryPane](../src/components/library/LibraryPane.tsx)).
2. **A coherent working-deck and snapshot model.** The UI distinguishes locally stored working changes from a named saved deck. Save As explains its snapshot role; opening a snapshot while dirty presents a replacement warning. Editable-copy replacement explicitly preserves the entry position and fit mode, protects the original SRD and saved decks, and explains what cancellation leaves behind. Keep those safeguards and concepts when moving controls.
3. **Useful progressive disclosure and output-specific tools.** Narrow library filters move into a sheet; less frequent actions move into a labeled menu; phone deck appearance settings start collapsed. Print selection exposes continuation cards only when needed. Table printing supplies a dedicated sheet preview and summary. Those are appropriate different interaction patterns for different tasks, rather than inconsistency to eliminate wholesale.

## Design health: Nielsen heuristics

Scores describe only inspected states and supporting source. They are expert judgments, not measured user success rates or an accessibility certification. A 4 would require substantially stronger evidence of excellence across the relevant flows.

| Heuristic | Score / 4 | Specific supporting evidence |
| --- | --- | --- |
| Visibility of system status | 3 | Entry counts, named-deck status, physical-card count and table selection counts communicate changes. Navigation to Details can nevertheless obscure the working collection on narrow screens. |
| Match with the real world | 3 | Library, deck, cards, paper and named snapshots map to the product task. “Details” actually leads first to a card preview, and the SRD Edit dialog says “Edit custom spell.” |
| User control and freedom | 3 | Escape/cancel, search reset, abbreviation undo and explicit replacement confirmations were exercised. Automatic view changes impose extra return navigation; undo is not universal. |
| Consistency and standards | 2 | Similar inspection intents take different paths: Library selection replaces the desktop table, while table details use a modal. On narrow layouts, Spell Cards inside Deck navigates to Details. |
| Error prevention | 3 | Blank-name validation, dirty-open confirmation, scoped multi-page removal and editable-copy replacement provide useful guardrails. Destructive commits and concurrency branches were not comprehensively tested. |
| Recognition rather than recall | 2 | Primary library actions are visible or labeled. Conditional editable-copy access, nested table management and Full table sorting require learning which surface exposes which capability. |
| Flexibility and efficiency | 3 | Search, bulk append, table sort, committed order and cross-page selection provide meaningful accelerators. Narrow-screen repeated adding and compact-row sorting remain less efficient. |
| Aesthetic and minimalist design | 3 | The interface groups controls coherently and discloses advanced filters. Permanent appearance controls and a second deck representation compete with table work. This score is about task relevance, not a request to reduce baseline density. |
| Error recognition and recovery | 3 | “Name is required,” empty-search recovery, explicit dirty-open scope and backup review provide concrete next actions. Storage failures, missing references and conflict recovery were not induced. |
| Help and documentation | 3 | Print settings help, Legend, persistence explanations, transfer-scope descriptions and the README cover consequential decisions. Conditional authoring capabilities still need better entry-point explanation. |

**Total: 28/40 — Good**, using the skill's rating bands. All ten heuristics have specific supporting evidence, but the coverage limitations above still apply. The score is not a claim that every error, device or accessibility path works.

## Five priority findings

Priority uses the skill's P0–P3 scale. All five findings are **P2: recoverable friction**. Their order expresses recommended sequencing within P2. There is insufficient evidence for a P0 blocker or P1 release-blocking failure.

### 1. The deck table inherits a workspace designed for single-card inspection

**Evidence — observed and source-supported.** At 1440 × 1000, Table occupies the central region while the library remains on the left and a separate active-deck list remains on the right. The default table's later columns extend beyond the visible center width and require horizontal navigation. The right side continues to expose card design, background, Legend and the same deck entries while the user is already managing those entries in the table. The shell specifies clamped side panes and a central minimum; it has no user-controlled pane resizing ([AppShell](../src/components/AppShell.tsx)).

In the 768px tablet Deck view, appearance settings remain expanded above the deck entries. In the observed populated state, the first entry begins around the lower half of the available vertical workspace. Phone mode already makes these settings collapsible, demonstrating that permanent visibility is not required for every task.

**Impact.** A comparison/sorting task receives constrained width while space is assigned to another representation of the same collection and unrelated card-appearance settings. This is observed displacement, not proof that horizontal scrolling is intrinsically wrong. More fields or longer text will plausibly increase the cost, but that additional impact was not measured.

**Recommendation.** Let Table use most of the workspace. Keep deck identity, status, Save/Open and the relevant print action in a compact deck toolbar. Collapse the entry list while Table is active and make the library an optional add-spells region. Put card design/background in a contextual Card appearance disclosure near preview/card output, rather than persistently beside table work.

**Trade-off.** Hiding the library or secondary deck list reduces simultaneous browsing/reordering visibility. Preserve an explicit Add spells toggle and a manual-order control; do not remove the current direct assembly path. Start with table-specific expansion rather than adding general draggable splitters, which introduce their own persistence, minimum-width and keyboard obligations.

### 2. Adding and inspecting spells can change the user's work region automatically

**Evidence — observed and source-supported.** On the 390px phone, Library → search “light” → Add Light moves to the Details tab after the asynchronous add succeeds. Returning to Library retains the query. On desktop, opening Table and then selecting Acid Arrow in the library hides the table and shows the card preview. The implementation explicitly switches Wide table presentation to cards for inspection; successful Add selects the added spell and requests Details navigation ([LibraryPane](../src/components/library/LibraryPane.tsx), [AppShell](../src/components/AppShell.tsx)).

**Impact.** Phone assembly of several individually chosen spells repeats a return-to-Library step. Desktop comparison work is interrupted by inspecting a candidate from the adjacent library. Neither action loses deck data, and retained filters reduce the recovery cost. The issue is the involuntary navigation, not missing persistence.

**Recommendation.** Keep Library active after Add, confirm membership in the row and offer an explicit View card action. Opening a library row may intentionally open a preview, but it should not silently replace Table as the preferred workspace. While Table is active, inspect the candidate in a contextual side inspector or a dialog that returns to Table on dismissal.

**Trade-off.** Immediate preview is useful when checking fit after every addition. Retain row selection/View card as an explicit route. Validate whether a nonmodal inspector or an existing-style dialog better supports comparison before committing to a new component pattern.

### 3. Narrow-screen navigation mixes location, presentation and management

**Evidence — observed and source-supported.** Phone navigation offers Library, Details and Deck. Inside Deck, Spell Cards and Table look like alternate deck presentations. Choosing Spell Cards actually navigates to Details, where one selected spell is previewed. Table remains inside Deck; its Manage deck control then replaces the table with deck controls and entries. The same collection consequently has a top-level tab, an inner presentation switch and a separate management state ([AppShell](../src/components/AppShell.tsx)).

The tablet model preserves Library but alternates Details and Deck; card appearance is edited in Deck while its visible result belongs to Details. Source supports state preservation across these changes, but the user still has to move between mutually exclusive work regions.

**Impact.** The labels do not reliably predict whether an action changes the current object, its representation or its location. This inconsistency is observed; a first-time user's degree of confusion is a hypothesis. It also makes instructions more conditional across device classes.

**Recommendation.** Establish stable responsibilities: Library for finding/adding, Preview for the selected spell/card, Deck for working-collection operations. Keep Deck's identity and Save/Open/Print available in its List and Table views. If Spell Cards means selected-card preview, label it Preview card and present it as navigation, not a peer deck presentation. If it means a real deck-wide card view, implement that only after validating demand. Keep appearance controls with the preview or give them an explicit preview link.

**Trade-off.** A true deck-wide card gallery could be costly and visually heavy; renaming the existing route and unifying deck controls is a smaller intervention. Do not add a gallery merely to justify the current label. Bottom navigation is a possible phone refinement, but the evidence does not establish thumb reach as a defect requiring it.

### 4. Reading, local SRD notes and editable copies are difficult to distinguish at entry points

**Evidence — observed and source-supported.** Details shows the card first; Show details opens a full-text dialog with no Add or Edit action. Acting after reading requires closing it and returning to the parent. Ordinary SRD Edit opens a dialog titled “Edit custom spell,” explains that only verbal/somatic notes are stored, and displays the broader form with most fields disabled. Create editable copy appears only when the SRD spell is already in the deck. Applying a reviewed short description is restricted to that initial copy flow; it disappears in ordinary editing of the saved custom copy ([DetailsPane](../src/components/details/DetailsPane.tsx), [SpellDetailsDialog](../src/components/details/SpellDetailsDialog.tsx), [CustomSpellForm](../src/components/details/CustomSpellForm.tsx)).

**Impact.** Users must discover the distinction between reading rules, editing local notes and creating an editable spell through different controls and conditional states. The short-text feature is particularly hard to discover from a long preview alone. Whether users actually miss it requires testing. The enabled short-text branch was not exercised here.

**Recommendation.** Name the actions for their real scope: Read full spell, Edit component notes, Create editable copy. Make the limited-note editor show the relevant fields without the full disabled spell form. Consider Add to deck in full rules, and expose a contextual explanation near a long-card fit result when an editable copy/short-description route is available. Preserve provenance, language capture and the explicit deck-entry replacement confirmation.

**Trade-off.** Do not expose a global Shorten button that appears to modify bundled text or generate new text. Expanding editable-copy creation to out-of-deck spells changes the current contract and needs a separate product decision. Clear labeling and explanatory entry points can improve discoverability without changing that restriction.

### 5. Compact table rows conceal capabilities while retaining controls for the full table

**Evidence — observed and source-supported.** At 390px, Table becomes a list of spell cards showing name and limited metadata, with Open details and Remove. Columns still opens a chooser described as choosing data columns to show in the table. Sorting is available through full-table headers after enabling Full table, which restores a horizontally scrollable table. Compact rows do not render the chosen data-column set ([DeckTable](../src/components/deck/table/DeckTable.tsx), [TableRows](../src/components/deck/table/TableRows.tsx), [table CSS](../src/components/deck/table/deck-table.css)).

**Impact.** A phone user seeking a different order must discover a display-mode switch before reaching sorting. Column choices have no direct visible effect on compact rows, although they matter to full-table viewing and print output. This is a mismatch in control scope, not evidence that table preferences are lost.

**Recommendation.** Add a compact Sort by control with direction and Use deck order. Describe Columns as Full table / print columns while compact rows are shown, or make the selected fields appear in those rows when practical. Retain Full table as an explicit advanced comparison option. Move infrequent sort-commit and reset operations into a coherent secondary group without obscuring the current sort status.

**Trade-off.** Rendering every enabled column in each compact row could recreate a very long mobile table. A concise list plus sort control is the safer initial experiment. Preserve Apply table sort to deck as a distinct action: visual order and persistent deck order intentionally differ.

## Cognitive load and representative users

The intrinsic complexity comes from spell rules, language, physical card fitting, saved snapshots and browser printing. Those are real product requirements. Avoid solving them by adding mandatory setup steps. Extraneous effort comes from remembering where the selected spell, deck operations and table capabilities are currently exposed.

| Cognitive-load prompt | Assessment |
| --- | --- |
| Single focus | Friction in Table: library, table and second deck list remain simultaneously prominent. Useful for assembly, less useful for comparison. |
| Chunking | Generally strong: filters, deck controls, entries and print selection have recognizable groups. |
| Grouping | Mixed: appearance controls affect the preview but live in another pane; tablet users switch regions to inspect the result. |
| Visual hierarchy | Generally readable; task relevance changes more than the persistent allocation does. No general restyling is recommended. |
| One decision at a time | Print and replacement dialogs focus decisions effectively; authoring exposes full-form context even for limited SRD notes. |
| Minimal choices | Advanced filtering is appropriately disclosed; table sort/reset/commit controls could be more contextual on phone. |
| Working memory | Navigation requires remembering the relationship between Details, Spell Cards, Table and Manage deck. |
| Progressive disclosure | Strong in narrow library and print flows; weaker in expanded tablet/desktop appearance settings and conditional copy/short-text discovery. |

There are four clear friction prompts here—single focus, grouping, working memory and uneven progressive disclosure—with secondary concerns in decision sequencing and choices. This is a diagnostic summary, not a validated cognitive-load score.

- **Jordan, first-time user:** can start by searching and adding without a tutorial. Observed obstacles to a predictable mental model are Details versus Show details, and the SRD form title. Hypothesis: users interpret Edit as permission to change full spell text and overlook the deck-dependent copy path. Test by asking someone to shorten a long SRD card without naming the required feature.
- **Alex, experienced deck builder:** benefits from Append all, table sorting, selection across pages and explicit sort-to-deck commit. Observed constraints are the table's center-column width and replacement by library inspection. Test mixed work: compare candidates, add two spells, reorder the deck and print a filtered reference table without losing the working table state.
- **Casey, interrupted phone user:** benefits from preserved search and a single focused pane. Adding moves away from Library and sorting requires Full table. Hypothesis: these extra transitions are more costly than having fewer controls onscreen. Test individual multi-spell assembly and returning after interruption; do not infer one-handed usability from viewport screenshots.

No real users participated. These are expert task analyses, not simulated evidence of frustration or measured completion time.

## Structural alternatives

These concepts are meaningfully different allocations of the existing capabilities. None is automatically superior just because it is possible. Schematics omit styling and are not implementation specifications.

### A. Adaptive workspace with task-specific allocation — recommended

Keep concurrent browse/inspect/assemble on wide screens. In Table, collapse redundant regions and use an on-demand inspector. Give narrow layouts consistent destinations and a shared deck toolbar.

```text
WIDE: browse / inspect
+-------------+-------------------------+------------------+
| Library     | Selected spell / card   | Active deck      |
| Search      | Read full spell         | Name · status    |
| Filters     | Card appearance [open]  | Save Open Print  |
| Results +   | Physical / fit preview  | Ordered entries  |
+-------------+-------------------------+------------------+

WIDE: table work
+--------------------------------------------------------+
| Active deck · status · Save Open · List/Table · Print   |
+--------------------------------------------------------+
| Search/filter · Sort · Columns · Add spells [toggle]    |
| Deck table uses available width                       |
|                                   Inspector [on demand]|
+--------------------------------------------------------+

PHONE
| Library | Preview | Deck |
Library: search/filter, add in place
Preview: read rules/card, appearance, explicit deck action
Deck: identity + Save/Open/Print, List/Table, direct Sort
```

**Advantages:** preserves the strongest existing assembly path, addresses table width directly, reduces automatic navigation and can be delivered in bounded changes. **Costs:** more explicit state rules for opening an inspector/library during table work; decisions about what returns focus and which presentation preferences persist. An optional library can make adding less discoverable unless the trigger remains labeled.

### B. Task-oriented shell: Build, Review and Print

```text
| Build | Review | Print | Collection tools |
Build:  Library + ordered deck; selected-spell inspector
Review: Full-width deck list/table + card/rules inspector
Print:  Card or table output, appearance, paper, selection
```

**Advantages:** provides each task a suitable workspace and makes output preparation a clear destination. Most attractive if real users work in distinct assembly and production sessions. **Costs:** creating explicit task modes can turn quick browse-and-print use into extra navigation. Appearance changes, fit review and deck edits must remain accessible across modes without duplicated controls or inconsistent state. Considerably more shell, routing/focus and responsive validation work than A.

**Decision:** credible future alternative, not currently justified as the default. Validate whether users naturally separate those tasks before building it. Do not make Build → Review → Print a forced sequence.

### C. Deck-first canvas with an add-spells drawer

```text
| Active deck · Save/Open · Cards/Table · Print |
| Deck canvas or full-width table              |
|                                             |
| [Add spells] -> Library drawer               |
| Select entry -> contextual card/rules panel  |
```

**Advantages:** excellent workspace utilization for revisiting an existing deck; one collection-centered mental model, with inspection contextual to an entry. **Costs:** a fresh user starts with an empty canvas and a hidden library. Repeated browsing involves opening or retaining the drawer, and simultaneous reference comparison becomes harder on smaller screens. A persisted drawer can gradually recreate the original panel layout without improving it.

**Decision:** useful as an optional focus view, particularly for Table; weaker as the entire product's entry experience because browsing is central to the README's purpose.

### Comparative evaluation

The following are qualitative design judgments, not measured performance results. Complexity is relative to the current implementation and includes state/focus/responsive work, not just CSS.

| Criterion | Current shell | A: adaptive workspace | B: task-oriented shell | C: deck-first canvas |
| --- | --- | --- | --- | --- |
| Browse, inspect and add on desktop | Strong simultaneous context | Preserved | Strong in Build; mode transition for review | Library starts behind an action |
| Compare/sort a deck table | Width constrained by both side regions | Broad workspace; optional inspector | Strong in Review | Strong default canvas |
| Individual additions on phone | Add navigates to Details | Add in place; explicit preview | Depends on Build design | Drawer can support add in place |
| Discoverability | Library obvious; conditional routes less obvious | Clearer stable responsibilities; optional panes need labels | Task labels help orientation; internal features still need discovery | Existing deck clear; empty-state browse less obvious |
| Cognitive load | Spatial continuity, but mixed navigation models | Lower transition ambiguity; some contextual state | Explicit modes; adds global navigation decisions | One central object; hidden library increases recall |
| Interaction effort | Low for direct desktop assembly; repeated returns on phone | Targets observed extra transitions | Extra mode changes for short mixed tasks | Extra drawer entry for browsing |
| Workspace utilization | Good for card assembly, weaker for table | Matches space to current task | Strong within each mode | Strong for existing decks |
| Implementation complexity | Baseline | Low–medium in stages; inspector is medium | High | Medium–high for a wholesale replacement |

Do not adopt B or C solely for visual simplicity. Their advantages must outweigh the loss of immediate library access and the cost of new navigation rules.

## Prioritized recommendations and validation

| Order | Recommendation | Success condition | Cost / principal risk |
| --- | --- | --- | --- |
| 1 | Keep Add in Library and stop incidental inspection from replacing Table. | Assemble several chosen spells on phone without repeated Library returns; inspect a desktop candidate and return to the same table state. | Low–medium; preserve an easy route to checking the newly added card. |
| 2 | Give Table a wider workspace and compact shared deck controls; make appearance contextual. | Default table fields receive more usable width; saving/opening stay available; direct library access remains clear. | Medium; avoid hiding useful assembly context by default outside Table. |
| 3 | Clarify Preview/Deck responsibilities and remove the narrow-layout navigation surprise. | Users can predict the destination of each switch; List/Table share deck actions without a separate management detour. | Medium; update responsive behavior contracts and focus handling. |
| 4 | Add compact Sort by and clarify column scope. | Users sort without Full table; column/print choices have an accurate explanation. | Low–medium; retain the distinction between display sort and stored order. |
| 5 | Label note editing accurately and improve copy/full-rules entry points. | Users distinguish notes from a full editable copy and find a supported shortening route for a long card. | Low for labels/limited form; medium for action placement and conditional discovery. |

Before committing to a larger shell redesign, compare the current UI with an A prototype using four task scenarios: selective phone assembly, desktop candidate comparison while in Table, shortening a long printable spell, and preparing card versus table output from a saved deck. Record navigation reversals, lost orientation, missed controls and task completion; no fabricated target times are supplied here. Include both first-time and returning users. Preference alone should not decide the architecture.

Any accepted implementation should preserve search/filter/scroll state, selected spell identity, table selection and sort semantics, deck persistence/snapshot boundaries, safe rendering and accessible focus management. Changes to specified navigation require updating the authoritative specification, with implementation validation appropriate to the affected flows.

## Minor observations, open questions and coverage gaps

Transfer organization has a defensible ownership model: spell definitions in Library, deck references under deck actions, whole-collection backup in the header. The inspected dialogs explain the difference, and custom export explicitly points to complete backup. Do not merge these file formats merely to reduce menu count. A unified transfer entry point could help discovery, but there is no demonstrated scope-confusion failure here.

Physical-size preview leaves spare space around short cards, especially on desktop. That is partly intentional and useful for output confidence; spare space alone is not a defect. Preserve the explicit Physical/Fit width distinction rather than making a card look larger by silently changing print geometry.

The main unresolved product questions are whether users spend more time choosing spells or revising established decks, whether full rules are commonly read before adding, and whether phone use is primarily assembly or reference. Those answers could change the relative value of A, B and C. They do not prevent the smaller observed-friction fixes.

**Not verified:** physical touch/pen behavior, virtual-keyboard occlusion, drag-and-drop or keyboard reordering, 200% browser zoom, screen-reader announcements, complete keyboard-only workflows, contrast compliance, browser Back/history expectations, alternate themes, Firefox/Safari, installed-PWA behavior, production offline precaching, network throttling, storage quota errors, stale/concurrent writes, missing-reference repair, enabled reviewed-short-description application, individual import collision commits, personal-background upload/removal, table-print infeasibility, very large decks or physical printing. About, Privacy Policy and Custom Spells Guide content were not comprehensively reviewed. These gaps must not be read as failures.

This was a read-only behavioral audit with one requested Markdown deliverable. No normalization, build, deployment, unit suite or E2E suite was run: no application/data/configuration changes required those checks. The browser exploration above is manual audit evidence, not a claim that existing automated tests passed. Temporary automation locator timeouts were resolved by checking actual accessible names or waiting for rendered state; they were not counted as product defects.

## Final assessment

Retain the immediate relationship between library, selected spell and active deck; retain context preservation, snapshot safety and focused output dialogs. The most significant shortcomings are the table's constrained allocation, involuntary presentation changes and overlapping narrow-screen navigation concepts. Conditional authoring discovery and compact-table control scope are secondary but concrete improvements.

**Incrementally restructure.** Start with intent-preserving Add/inspection behavior and a table-focused allocation, then unify navigation responsibilities. A fundamentally new task-oriented shell should remain a tested alternative, not a prerequisite for improving the current product.
