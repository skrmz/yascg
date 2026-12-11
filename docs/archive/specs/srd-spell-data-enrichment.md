# D&D 2024 / SRD 5.2.1 — Spell Data Enrichment Guide

The [implementation record](#8-implemented-feature-and-follow-up) describes the delivered feature and its open questions. Sections 1–7 preserve the original research and proposals from 2026-12-06. See the [implementation plan](../plans/srd-spell-data-enrichment-plan.md), [product spec](../../specs/MAIN-spec.md), and [SRD pipeline](../../srd-data-pipeline.md).

## 1. Decision

Use **Open5e's bulk 2024 spell JSON fixture** as the primary enrichment source. It can be downloaded once and processed entirely offline; no API calls per spell are necessary. Use the existing application spell collection as the whitelist and preserve its IDs, descriptions, classes, subclasses and other existing fields. Do not import additional spells automatically.

Use the 5e-bits bulk JSON as a secondary source, Foundry activities for more complex mechanics if needed, and the official SRD 5.2.1 as the final rules authority. Do not depend on D&D Beyond's undocumented service for the initial implementation.

## 2. Primary source: Open5e (single JSON file)

- [GitHub file](https://github.com/open5e/open5e-api/blob/staging/data/v2/wizards-of-the-coast/srd-2024/Spell.json)
- [Direct raw JSON download](https://raw.githubusercontent.com/open5e/open5e-api/staging/data/v2/wizards-of-the-coast/srd-2024/Spell.json)
- [API documentation](https://open5e.com/api-docs)
- Optional API: `https://api.open5e.com/v2/spells/?document__key=srd-2024` (check pagination and response shape if using it; unnecessary for bulk download).

```bash
curl --fail --location --retry 3 'https://raw.githubusercontent.com/open5e/open5e-api/staging/data/v2/wizards-of-the-coast/srd-2024/Spell.json' -o open5e-spells-2024.json
jq length open5e-spells-2024.json
jq '.[] | select(.pk == "srd-2024_chromatic-orb") | .fields' open5e-spells-2024.json
```

The raw file was successfully inspected during research. It is an array of Django fixture records, not an array of flat spells. Each record has `model: "api_v2.spell"`, `pk` (e.g. `srd-2024_chromatic-orb`), and a `fields` object. `fields.document` is `srd-2024`. The source branch is mutable; pin a Git commit and record a SHA-256 hash of the downloaded file for reproducibility.

### Field mapping

Proposed additive fields; adapt naming to the application's conventions. All source paths below are relative to the fixture's `fields` object.

| Application field             | Open5e field                                  | Mapping / caveat                                                                            |
| ----------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `requiresAttackRoll`          | `attack_roll`                                 | Boolean; preserve unknown if missing or invalid.                                            |
| `requiresSavingThrow`         | `saving_throw_ability`                        | Recognized ability means true; empty string is source-reported none, subject to validation. |
| `saveAbility`                 | `saving_throw_ability`                        | Normalize to full lowercase ability name, or null.                                          |
| `saveDcAbilityId`             | `saving_throw_ability`                        | Optional DDB-compatible mapping below.                                                      |
| `damageRoll`                  | `damage_roll`                                 | Formula string; may describe only one damage event.                                         |
| `damageTypes`                 | `damage_types`                                | List; does not encode whether types are alternatives or cumulative.                         |
| `targetType`                  | `target_type`                                 | Advisory only.                                                                              |
| `targetCount`                 | `target_count`                                | Advisory; not a reliable maximum for AoE or bouncing spells.                                |
| `rangeValue`, `rangeUnit`     | `range`, `range_unit`                         | Retain original human-readable range for self/touch/special cases.                          |
| `areaOfEffect`                | `shape_type`, `shape_size`, `shape_size_unit` | Preserve nulls; shape may be missing or ambiguous.                                          |
| `reactionCondition`           | `reaction_condition`                          | Trigger text, where available.                                                              |
| `components.materialCost`     | `material_cost`                               | Validate currency, amount and missing costs against text.                                   |
| `components.materialConsumed` | `material_consumed`                           | Validate against text; known incorrect record below.                                        |

Optional DDB ability IDs: Strength=1, Dexterity=2, Constitution=3, Intelligence=4, Wisdom=5, Charisma=6. Prefer portable names unless numeric interoperability is required. This is the **saving creature's ability**, not the caster's spellcasting ability or numerical save DC. Actual spell save DC is character-dependent (normally 8 + proficiency bonus + spellcasting ability modifier, plus applicable bonuses).

Open5e does not expose a distinct melee/ranged spell attack field in the inspected fixture. Use a corroborated secondary source or explicit rules text for `attackType`. Do not infer it from range alone.

### Verified examples and defects

The following fields were inspected directly in the raw fixture:

| Spell         | attack_roll | saving_throw_ability | damage_roll | damage_types                                 |
| ------------- | ----------- | -------------------- | ----------- | -------------------------------------------- |
| Chromatic Orb | true        | empty                | 3d8         | acid, cold, fire, lightning, poison, thunder |
| Fireball      | false       | dexterity            | 8d6         | fire                                         |
| Ice Knife     | true        | dexterity            | 1d10        | piercing, cold                               |
| Acid Splash   | false       | dexterity            | 1d6         | acid                                         |

**Important: this dataset is not mechanically authoritative.**

- Chromatic Orb reports `material_cost: null` and `material_consumed: true`, although the spell requires a diamond worth at least 50 GP and does not specify consumption. Correct to 50 GP minimum and false after rules validation. Its six damage types are alternatives, not six damage rolls. Its bounce logic cannot be inferred from `target_count: 1`.
- Ice Knife's structured formula omits the separate 2d6 cold explosion; its two damage types must not both be assigned 1d10. Both attack and saving throw flags must remain true.
- Fireball reports `target_count: 1` despite affecting an area. Its save-success half damage is present in the description, not a dedicated field in this fixture.
- Acid Arrow reports only the initial 4d4 damage, omitting delayed damage. Its miss behavior also requires explicit modeling if needed.

## 3. Secondary source: 5e-bits (single JSON file)

- [GitHub file](https://github.com/5e-bits/5e-database/blob/main/src/2024/en/5e-SRD-Spells.json)
- [Direct raw JSON download](https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2024/en/5e-SRD-Spells.json)
- [API list](https://www.dnd5eapi.co/api/2024/spells)
- [Example API record](https://www.dnd5eapi.co/api/2024/spells/chromatic-orb)
- [API spell schema](https://docs.dnd5eapi.co/api/2024/get-a-spell-by-index)

```bash
curl --fail --location --retry 3 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2024/en/5e-SRD-Spells.json' -o 5e-bits-spells-2024.json
jq length 5e-bits-spells-2024.json
jq '.[] | select(.index == "chromatic-orb")' 5e-bits-spells-2024.json
```

The raw file was inspected and contains flat spell objects keyed by `index`. The GitHub repository was archived on 2026-10-02; use a pinned snapshot rather than expecting updates.

Potential supplemental fields: `attack_type`, `damage.damage_at_slot_level`, `damage.damage_at_character_level`, `damage.damage_type`, `dc.dc_type`, `dc.dc_success`, `area_of_effect`, `heal_at_slot_level`. Inspect actual record types and presence rather than assuming the API's documented schema is fully populated.

**Critical finding:** the inspected 2024 bulk file's Acid Splash and Entangle records lack a structured `dc` despite explicit saving throws in their descriptions. Acid Splash only has base damage at slot key `0`, despite character-level scaling. Circle of Death likewise only lists base slot damage despite upcasting. Therefore, this file is supplemental, not a reliable replacement for Open5e's saving-throw flags. Missing optional fields must not be interpreted as false or zero.

The API index reportedly contains 339 spells (user-observed); verify both bulk file counts and exact name sets against the app's SRD 5.2.1 collection. The `2024` label alone is not proof of exact patch-version parity.

## 4. Optional deeper sources

### Foundry VTT DnD5e

- [Repository](https://github.com/foundryvtt/dnd5e)
- [Activities documentation](https://github.com/foundryvtt/dnd5e/wiki/Activities)

The `spells24` compendium uses individual YAML source files (as confirmed by the user's inspection). One download of the repository is enough; no individual HTTP requests are needed:

```bash
git clone --depth 1 https://github.com/foundryvtt/dnd5e.git foundry-dnd5e
find foundry-dnd5e/packs/_source -iname '*chromatic*'
```

Locate the 2024 pack (not the legacy pack), parse YAML with a safe loader, and inspect `system.activities`. Attack and save activities can supply attack type, saving ability, damage parts and scaling where populated. Handle activities independently, including later effects, summons and utility activities. Actual YAML records and exact schema paths beyond `system.activities` have not been independently verified here; validate against the chosen commit before building a converter. Only use records matching the existing SRD whitelist.

### D&D Beyond (undocumented, lowest priority)

[Community endpoint investigation](https://github.com/eschatus/beyond-mcp/blob/main/docs/ddb-endpoint-atlas-notes.md) reports unauthenticated access to:

```text
https://character-service.dndbeyond.com/character/v5/game-data/classes
https://character-service.dndbeyond.com/character/v5/game-data/spells?classId=3&classLevel=20
```

Retrieve the class catalog to discover actual 2024 IDs instead of guessing. The ID 3 is the user's Druid candidate, not independently verified as the 2024 Druid. Request each relevant class at level 20, validate responses, filter legacy and non-SRD entries, and deduplicate by definition ID and canonical SRD identity. Class lists may omit feat-, subclass- or species-only spells; level 20 completeness is not guaranteed. Inspect `definition.requiresAttackRoll`, `requiresSavingThrow`, `saveDcAbilityId`, `attackType`, `modifiers` and scaling if returned. Character responses are known to have these properties, but identical game-data response schemas have not been established. No live endpoint testing was completed. Do not bypass authentication or assume public accessibility grants redistribution rights.

## 5. Implementation specification

### Data acquisition and local storage

Download the complete Open5e and, where needed, 5e-bits 2024 spell JSON datasets once and store them as versioned local source files within the repository, subject to applicable licensing and attribution requirements.

The enrichment script must read these local files directly. Record the original source URLs, Git commit identifiers and SHA-256 hashes for reproducibility.

The curl, jq and API examples in this specification are illustrative research and data-acquisition commands only. They are not implementation requirements or application dependencies.

Do not implement automatic downloads, API clients, per-spell HTTP requests, remote-data caching or runtime network dependencies.

Source updates must be deliberate development-time operations. The application must consume only the resulting local, validated and enriched spell dataset.

### Minimal first-pass enrichment

1. Download the Open5e bulk fixture once; store it as a versioned input or retain its pinned URL, commit and hash.
2. Load existing app spells without modifying the original file. Match `srd-chromatic-orb` to `srd-2024_chromatic-orb` using anchored prefix removal; for unmatched records use normalized names with explicit aliases and verify level and school. Do not fuzzy-match silently. Reject duplicate keys or ambiguous matches.
3. Extract the priority fields (attack flag, save flag, save ability), then optionally damage and targeting metadata. Preserve all existing fields and subclass data. Use nullable values for unresolved mechanics; do not overwrite existing verified values automatically.
4. Review conflicts and known source defects against SRD 5.2.1. Store corrections in an explicit override file with reasons and provenance.
5. Produce one enriched JSON dataset for offline use and a machine-readable validation report. No network requests should occur at card-generation time.

Example Python starter for extracting priority fields from the downloaded fixture (standard library only; does not write or mutate app data):

```python
import json
from pathlib import Path

ABILITIES = dict(zip(
    ('strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'),
    range(1, 7),
))
PREFIX = 'srd-2024_'

records = json.loads(Path('open5e-spells-2024.json').read_text(encoding='utf-8'))
index = {}
for record in records:
    if record.get('model') != 'api_v2.spell':
        continue
    fields = record['fields']
    pk = record['pk']
    if fields.get('document') != 'srd-2024' or not pk.startswith(PREFIX):
        raise ValueError(f'Unexpected source: {pk}')
    key = pk[len(PREFIX):]
    if key in index:
        raise ValueError(f'Duplicate spell: {key}')
    index[key] = fields


def extract_priority_fields(app_spell):
    spell_id = app_spell['id']
    if not spell_id.startswith('srd-'):
        raise ValueError(f'Not an SRD spell: {spell_id}')
    f = index[spell_id.removeprefix('srd-')]
    if (f['level'] != app_spell['level'] or
            f['school'].casefold() != app_spell['school'].casefold() or
            f['name'].casefold() != app_spell['name'].casefold()):
        raise ValueError(f'Identity mismatch: {spell_id}')
    attack = f.get('attack_roll')
    save = f.get('saving_throw_ability')
    ability = save.strip().lower() if isinstance(save, str) else None
    known_save = ability in ABILITIES
    return {
        'requiresAttackRoll': attack if type(attack) is bool else None,
        'requiresSavingThrow': True if known_save else False if ability == '' else None,
        'saveAbility': ability if known_save else None,
        'saveDcAbilityId': ABILITIES.get(ability),
        'damageRoll': f.get('damage_roll') or None,
        'damageTypes': f.get('damage_types'),
    }
```

The result is a first-pass source assertion, not a verified rules interpretation. A blank save field is treated as source-reported false; a missing field or unrecognized ability remains unknown. Review false flags against text and distinguish saves, ability checks, weapon attacks, and attacks by summoned creatures. This starter is illustrative and has not been run against the full application dataset.

### Example output extension: Chromatic Orb

Merge these additional properties into the existing object; do not replace the original spell:

```json
{
  "requiresAttackRoll": true,
  "requiresSavingThrow": false,
  "saveAbility": null,
  "saveDcAbilityId": null,
  "attackType": "ranged",
  "damageRoll": "3d8",
  "damageTypes": ["acid", "cold", "fire", "lightning", "poison", "thunder"],
  "damageTypeSelection": "chooseOne",
  "damageScaling": {"type": "spellSlot", "baseLevel": 1, "increment": "1d8"}
}
```

Attack type, type selection and scaling here are derived from the supplied spell rules, not dedicated Open5e fields.

### Additional fields worth considering

For spell cards, prioritize melee/ranged attack type, saving throw ability, save-success outcome (half damage, no effect, special), material cost and consumption, damage/healing dice, damage type, AoE geometry, reaction trigger, and character-level versus spell-slot scaling. For combat automation, use an optional array of separate effects with their own triggers, saves, damage parts and timing. A single formula or saving ability cannot capture every spell. Keep unknown mechanics null rather than inventing defaults. Avoid overengineering if the goal is only displaying attack/save icons on cards.

### Acceptance criteria

- Existing SRD spell count and IDs are unchanged; report unmatched and duplicate records, source-only records and metadata conflicts.
- Verify exact SRD 5.2.1 spell membership and rules differences; never mix 2014 spells with 2024 spells. The anticipated 339 count is a sanity check, not sufficient validation.
- Regression tests: Chromatic Orb (attack only, selectable damage), Fireball (DEX save, half damage), Ice Knife (attack AND DEX save, separate damage events), Acid Splash (DEX save and cantrip scaling), Chill Touch (2024 melee spell attack), and a utility spell without attack or save.
- Review spells with multiple saves, fixed DCs, repeat saves, optional attacks, area damage and summon attacks. Do not confuse ability checks with saves.
- Preserve source provenance and record override reasons; provide an unknown-field/conflict report and ensure no runtime API dependency.

## 6. Licensing and verification limits

The [official SRD page](https://www.dndbeyond.com/srd) identifies SRD 5.2.1 as the May 1, 2025 English release under CC BY 4.0. Use the official attribution statement and applicable dataset notices when redistributing; do not assume all D&D Beyond or Foundry content is SRD-licensed. Verify repository/data-specific licenses separately.

The initial research inspected the two raw JSON files and sampled records. It left full record counts, exact patch-version parity, field completeness, live REST responses, and the application dataset for later verification. The Open5e fixture had demonstrable metadata defects. The proposal therefore called for validating its fields before using them.

## 7. D&D Beyond-style spell table: feasibility and implementation

**Goal:** Add character-independent columns to the existing spell-card generator comparable to D&D Beyond's Name, Time, Range, Hit/DC, Effect and Notes. All six columns are feasible offline, but exact D&D Beyond Effect and Notes parity is not available from the two inspected bulk datasets alone. Use a display formatter plus a small, reviewed metadata/override layer, not a live API dependency.

### 7.1 Column-by-column mapping

| Column | Existing app data / enrichment source                                                                                                    | Recommended display                                                | Feasibility                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Name   | Existing `name`                                                                                                                          | Chromatic Orb                                                      | Already available                                                                                |
| Time   | Existing `castingTime`; Open5e `casting_time`, `reaction_condition` for validation                                                       | `1 A`, `1 BA`, `1 R`, `10 min`, etc.                               | Already available; format locally                                                                |
| Range  | Existing `range`; Open5e `range_text`, `range`, `range_unit`, `shape_type`, `shape_size`, `shape_size_unit`                              | `90 ft.`, `Self`, `Touch`; optional AoE badge                      | Already available; AoE enrichment optional                                                       |
| Hit/DC | Open5e `attack_roll`, `saving_throw_ability`; 5e-bits `attack_type` and `dc` where populated                                             | `ATK (R)`, `ATK (M)`, `WIS save`, `ATK + DEX save`, `—`            | High feasibility after validation; numerical character bonuses/DC excluded                       |
| Effect | Open5e `damage_roll`, `damage_types`; supplemental healing/damage fields, Foundry activities, reviewed rules-derived tags and conditions | `3d8 (choose type)`, `Shapechanging`, `Control / Prone (optional)` | Partial direct extraction; curated summaries needed for non-damage and complex spells            |
| Notes  | Existing `components`, `duration`, `concentration`, `ritual`, `higherLevels`; Open5e material/AoE fields and reviewed scaling metadata   | `V/S/M`, `C · D: 1h · V/S`, `Targets: +1/slot · V`                 | Basic notes already available; structured upcasting and special notes need extraction/validation |

Use a label such as **Attack / Save** rather than Hit/DC if the application never handles character statistics. A spell attack bonus normally equals proficiency bonus + spellcasting ability modifier; save DC normally equals 8 + those values (before other bonuses). The user's level-4 sorcerer example has +6 and DC 14, but neither number belongs in a generic spell record. Preserve explicit fixed DCs only when the rules actually specify them. A dash means verified neither, not unknown; use `?` or an explicit unknown status for missing/unreviewed data. Both attack and save can apply to one spell.

### 7.2 Direct comparison of the three supplied examples

The Open5e and 5e-bits bulk records were reopened and inspected for these three spells. The proposed display below is intentionally character-independent and does not claim exact D&D Beyond UI parity.

| Name          | Time | Range  | Attack / Save | Effect                       | Notes                       |
| ------------- | ---- | ------ | ------------- | ---------------------------- | --------------------------- |
| Chromatic Orb | 1 A  | 90 ft. | ATK (R)       | 3d8 (choose 1 of 6 types)    | V/S/M; M: 50+ GP; +1d8/slot |
| Alter Self    | 1 A  | Self   | —             | Shapechanging                | C; D: 1h; V/S               |
| Command       | 1 A  | 60 ft. | WIS save      | Control; Prone (Grovel only) | Targets: +1/slot; V         |

- **Chromatic Orb:** Open5e reports attack true, no save, 3d8 and six damage types. Ranged attack, choosing exactly one damage type, material cost and damage scaling are supported by the rules text. Do not select Acid as though it were the universal type (D&D Beyond's example shows Acid, but the reason its UI selects that display is unverified). Show a compact choice label with all six types in a tooltip/details panel. Bounce is conditional and is not ordinary guaranteed additional-target scaling.
- **Alter Self:** Open5e reports attack false, no save, but also `damage_roll: "1d6"` and three physical damage types. That damage belongs to the optional natural-weapons mode, not the act of casting the spell. A formatter that prioritizes every nonempty damage formula would therefore misclassify this spell. Neither inspected record supplies a dedicated Shapechanging tag. Derive and review `effectTags: ["shapechanging"]` from the rules or another validated source; preserve optional weapon damage separately. Concentration is true and should be displayed even though the supplied D&D Beyond Notes example did not explicitly list it.
- **Command:** Open5e reports Wisdom save, attack false, empty damage formula/types, and base target count 1. Its description identifies Prone as a possible result of choosing Grovel; its `higher_level` text states one extra creature per slot level above 1. The inspected 5e-bits record also contains these mechanics in prose but lacks a structured `dc` object. Neither inspected record has a dedicated Prone condition field or structured target increment. A D&D Beyond `conditions` array is a plausible source of its Prone display (inspect the actual Command definition to confirm), but the supplied `tags: ["Control"]` alone does not establish that. Do not claim that D&D Beyond parses the description or uses a particular display priority without evidence. Prone is conditional, not the outcome of every Command.

### 7.3 What additional metadata is worth storing?

Keep the original spell fields and the attack/save enrichment from sections 2–5. Add the following only as needed for table rendering. Names are proposed, not mandatory. Null means unresolved; an empty array means reviewed and none applicable.

| Field                 | Type / example                                        | Source and handling                                                                                                     |
| --------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `attackType`          | `"ranged"`, `"melee"`, null                           | 5e-bits `attack_type` if present; rules text / Foundry attack activity otherwise                                        |
| `saveAbilities`       | `["wisdom"]`                                          | Open5e single save ability; extend for multiple saves after review                                                      |
| `effectTags`          | `["shapechanging"]`, `["control"]`                    | Curated taxonomy; no equivalent dedicated tag field in the sampled bulk records                                         |
| `conditionsInflicted` | array of `{condition, trigger}`                       | Reviewed text or validated activity/effect data; distinguish inflicting, removing, preventing and mentioning conditions |
| `effectSummary`       | `"Shapechanging"`                                     | Optional reviewed presentation override for effects that cannot be safely formatted from mechanical fields              |
| `damageTypeSelection` | `"chooseOne"`                                         | Rules/activity validation; never infer from a list alone                                                                |
| `healingRoll`         | formula or null                                       | 5e-bits healing fields where populated; validate ability modifiers and scaling                                          |
| `targetScaling`       | `{baseLevel: 1, additionalTargetsPerSlot: 1}`         | Extract from `higherLevels` / `higher_level`; review scope and exceptions                                               |
| `damageScaling`       | `{type: "spellSlot", baseLevel: 1, increment: "1d8"}` | Structured damage tables when complete, otherwise reviewed higher-level text                                            |
| `notesOverride`       | nullable string                                       | Rare presentation exception for special mechanics; not a substitute for existing duration/components fields             |

Example additive metadata for Command (reviewed against the 2024 text):

```json
{
  "requiresAttackRoll": false,
  "requiresSavingThrow": true,
  "saveAbility": "wisdom",
  "saveDcAbilityId": 5,
  "saveAbilities": ["wisdom"],
  "effectTags": ["control"],
  "conditionsInflicted": [{"condition": "prone", "trigger": "failed save and Grovel option"}],
  "effectSummary": "Control; Prone (Grovel only)",
  "targetScaling": {"baseLevel": 1, "additionalTargetsPerSlot": 1}
}
```

### 7.4 Offline pipeline and rendering rules

1. Import the Open5e bulk JSON once, joining only existing SRD 5.2.1 spells. Import 5e-bits only to fill corroborated gaps. Preserve the existing name, casting time, range, components, duration and other spell properties.
2. Produce a reviewed per-spell enrichment/override JSON keyed by the existing `srd-...` ID. For conditions, tags, healing, damage context and target scaling, use explicit rule-text extraction as a candidate generator, then review exceptions. A regex matching a condition name alone is not sufficient: e.g., Lesser Restoration removes conditions rather than inflicting them. Likewise, a damage formula can describe a later weapon attack, damage prevention threshold, or optional mode.
3. Keep the vocabulary compact and consistent (e.g., damage, healing, control, shapechanging, protection, movement, summoning, detection, communication, utility). These are application-defined labels, not official SRD tags. Permit multiple labels; never classify a spell solely by school.
4. Render columns at runtime from local normalized data. Prefer reviewed effect overrides for complex spells; otherwise format verified direct damage/healing, inflicted conditions and tags. Never silently treat optional, repeated or alternative damage as additive. Provide details/tooltips for secondary effects and conditions. Render Notes from existing fields in a stable order: concentration, duration (omit instantaneous), ritual, V/S/M, significant material costs/consumption, and verified scaling or special restrictions. Prefer separate notes tokens rather than storing duplicated formatted strings.
5. Do not require Foundry or D&D Beyond for the MVP. If manual review becomes burdensome, inspect Foundry 2024 activities and active effects for additional condition/status and scaling candidates, then normalize and validate them. The exact condition/status paths and completeness have not been independently established. D&D Beyond's undocumented class-spell endpoint remains optional, not necessary to implement these columns.

### 7.5 Additional acceptance criteria for the table

- Verify the three example rows above, plus Ice Knife (attack and save), Fireball (DEX and damage), a healing spell, a condition-removal spell and a utility spell without attack/save. Test multiple damage events, selectable types, non-damage conditions, multiple saves, and concentration/ritual notes.
- A spell with no attack/save must be distinguishable from unknown metadata. No character-dependent bonus/DC or arbitrary default damage type is embedded in the generic dataset.
- All six columns can be displayed offline. Missing or unreviewed Effect metadata should be shown as unknown or a clearly labeled generic summary, not invented. All overrides must carry rules provenance and remain within the SRD 5.2.1 whitelist.
- Exact D&D Beyond visual parity is not an acceptance criterion; accurate, compact and character-independent summaries are.

### 7.6 Verification references and limits

- [Open5e bulk fixture (three example records inspected)](https://raw.githubusercontent.com/open5e/open5e-api/staging/data/v2/wizards-of-the-coast/srd-2024/Spell.json)
- [5e-bits bulk spell data (three example records inspected)](https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2024/en/5e-SRD-Spells.json)
- [D&D Beyond 2024 Command rules and Damage/Effect display](https://www.dndbeyond.com/spells/2618985-command)
- [D&D Beyond forum discussion of Effect tags (historical, not authoritative for current UI)](https://www.dndbeyond.com/forums/d-d-beyond-general/general-discussion/30110-asterisk-in-the-effect-column-of-spells-on)

The D&D Beyond column examples are user-supplied observations. The research left the underlying UI implementation, Command `conditions` payload, Foundry status fields, and all-spell tag, condition, and scaling coverage unverified. The display model, taxonomy, and formatting conventions in this section were proposals. The implementation audited all 339 spells for attack and save mechanics, as recorded below.

## 8. Implemented feature and follow-up

### Data and provenance

- The offline normalizer uses a pinned Open5e candidate extract and a per-spell review against the official SRD 5.2.1 text. The source manifest records the immutable source URL, commit, checksums, attribution, and aliases. The normalizer checks exact official membership and verifies name, level, and school when matching candidates by canonical ID, explicit alias, or unique normalized name. Each review cites an official heading and page. Corrections and curated additions carry reasons. The full Open5e fixture stays local while its redistribution terms are unresolved. A developer who has the fixture can use the pipeline's optional checksum and extraction check. [Source manifest](../../../data/srd/enrichment/sources.json) · [Review data](../../../data/srd/enrichment/review.v1.json)
- All 339 spells matched across the canonical dataset, official review, and Open5e candidates. The audit report records 212 reviews with override or addition reasons, including 53 spells with candidate conflicts. Examples include an incorrect consumed-material flag for Chromatic Orb and missing attack and save mechanics for Arcane Hand. The report lists zero membership differences, unmatched spells, source-only records, or duplicates. Attack and save reviews cover all 339 spells. Effect has a reviewed summary or event for 112 spells. The other 227 show `?` for Effect. [Audit report](../../../data/srd/enrichment/report.json)
- Normalization merges the optional `mechanics` object into the English and German bundled datasets by SRD ID after translation validation. The drift gate covers the original fields, including IDs, order, and subclasses. Legacy cached datasets can omit `mechanics`. The bundled SRD schema owns the extension. Custom spells, editable copies, and deck and backup payloads continue to use their existing data contracts. The app reads local datasets, and the production assets exclude the audit inputs and report. [Bundled schema](../../../src/domain/srd-mechanics.ts) · [Migration tests](../../../src/test/srd-migration.test.ts)
- `mechanics` stores nullable attack and save flags, melee and ranged attack types, save abilities, explicit fixed DCs, repeat saves, and localized conditions. Separate damage and healing events can carry their own dice, damage type choices, outcomes, and slot or character-level scaling. Reviewed bilingual Effect text, material cost and consumption, target scaling, and restrictions cover cases that need more context. The release uses the official review and Open5e candidate extract. 5e-bits, Foundry, and D&D Beyond remained research sources. General area geometry, structured reaction triggers, numeric D&D Beyond ability IDs, and a general-purpose condition taxonomy or combat model remain outside the delivered schema.

### Deck Table and print

- **Attack / Save**, **Effect**, and **Notes** are optional display-only columns, disabled by default. The column picker applies to Full table, Compact rows, and table print. Recognized simple casting times are abbreviated. Compound and special times keep their original text, and Range uses the existing localized value. The README, product spec, pipeline guide, and About text in English and German cover the shipped feature.
- Attack / Save can show both mechanics and multiple save abilities. A dash means the review found neither. A question mark represents an unknown value. Custom spells can display their explicit save ability, with attack and Effect unknown. Unresolved deck entries show question marks in all three columns.
- Effect uses a reviewed summary or the first verified event. Row details and enabled print columns include secondary events, localized conditions, and scaling. Chromatic Orb keeps all six damage choices and its conditional bounce. Ice Knife shows separate piercing and cold events in the details and print. Alter Self describes its three modes and puts the optional natural-weapon damage in the details. Command ties Prone to Grovel and includes verified additional-target scaling. Notes shows concentration, non-instantaneous duration, ritual, V/S/M, significant material costs or consumption, then verified scaling or restrictions. [Summary formatter](../../../src/components/deck/table/mechanics.ts) · [Print cells](../../../src/components/deck/table/model.ts)

### Verification and open items

- The implementation run reported successful normalization, read-only normalization, a scoped project check, type checking, and the production build. It reported 830 passing unit tests and 38 passing Workers-preview browser tests. Browser coverage included German offline use, keyboard access to spell details with focus restored on close, and A4 printing with all columns enabled. The documentation review reran read-only normalization and 31 focused tests successfully and checked the existing build output for audit files.
- Should Effect coverage expand beyond the delivered 112 spells? The implementation plan permits partial coverage and uses `?` for the remaining 227. A follow-up would require rules review and English and German display text where needed.
- Is there a reason to redistribute the original Open5e fixture? The pinned extract and official review already support offline normalization. Confirm fixture-specific redistribution terms before deciding whether to vendor the full file.
