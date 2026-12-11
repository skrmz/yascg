# Audit custom spell JSON Schema and documentation consistency

## Objective

Perform an independent, evidence-based audit of the downloadable custom spell JSON Schema, the current Custom Spells Guide, and the application's actual import behavior.

A previous coding agent identified several potential inconsistencies. Independently verify each finding against the current codebase before recommending changes. Do not assume that the previous agent's findings or proposed solutions are correct.

**This is an investigation and recommendation task only. Do not modify any files yet.**

## Relevant files

Start by reading:

- `docs/custom-spells-guide.md`
- `src/data/custom-spell-card-json-schema.json`
- `src/domain/spells.ts`
- `src/domain/payloads.ts`
- `src/io/import-custom.ts`
- `docs/custom-spell-import-guide.md`
- `MAIN-spec.md`

Inspect additional implementation files, tests, validation functions, schema consumers, and build or distribution mechanisms as necessary.

Important: `docs/custom-spells-guide.md` has recently been revised. The previous agent may have reviewed an older version. Evaluate the current file, not historical wording or obsolete line references.

## Architectural context and preferences

The downloadable JSON Schema is primarily intended to help users generate directly importable custom spell JSON files using AI assistants.

It is not necessarily intended to represent every payload accepted by the application's importer.

Distinguish between:

- The authoritative runtime import contract.
- The intended AI generation contract.
- Provider-specific strict Structured Outputs requirements.

A generation schema may intentionally be more restrictive than the importer, provided that generated payloads remain import-compatible and the schema's purpose is accurately documented.

Prefer the simplest maintainable solution. Avoid introducing multiple schemas, additional conversion layers, dependencies, extensive documentation, or architectural changes unless a concrete requirement justifies them.

The Custom Spells Guide is already sufficiently long. Keep any proposed documentation changes concise.

## 1. Independently verify the previous findings

### 1.1. Schema purpose and description

The downloadable schema describes itself as a "Complete custom-spells import file", but appears to contain generation-specific constraints.

Determine its actual intended purpose from the implementation, documentation, references, and usage.

Assess whether the description is misleading and whether renaming or rewording it would resolve the issue without changing runtime behavior.

### 1.2. SRD overrides

The previous agent reported that:

- `srdSpellOverrides` is required in the downloadable schema.
- It is restricted to zero entries.
- Its items are typed as strings.
- The runtime importer accepts an optional array of actual override objects containing `spellId`, `locale`, `verbalDescription`, and `somaticDescription`.

Verify these claims.

Determine whether requiring an empty override array is an intentional and appropriate restriction for AI-generated files.

Verify the consequences of omitting the field versus supplying an empty array, including whether either affects existing local overrides.

Recommend the simplest safe generation contract.

The user does not want extensive SRD override documentation in the Custom Spells Guide. Retain a brief explanation unless additional information is essential.

### 1.3. Empty spells array

The downloadable schema specifies `spells.minItems: 1`.

The previous agent reported that the runtime importer accepts `spells: []`, including override-only imports.

Verify the actual behavior.

Determine whether the minimum-item constraint should remain as an intentional generation-specific restriction rather than being treated as an import compatibility defect.

### 1.4. Missing validation constraints

The previous agent reported that the downloadable schema omits the following runtime constraints:

- `id` and `name`: maximum 120 characters.
- `castingTime`, `range`, and `duration`: maximum 500 characters.
- Component detail strings: maximum 500 characters.
- `subclasses` items: maximum 500 characters.
- `description` and `higherLevels` items: maximum 20,000 characters.
- `sourceLabel`: maximum 500 characters.
- `updatedAt`: minimum 0.
- `classes` and `subclasses`: unique array items.

Verify each constraint against the actual runtime implementation.

Also investigate:

- Minimum string lengths and whitespace normalization.
- Empty and whitespace-only description entries.
- The exact validation semantics of `description` and `higherLevels`.
- The combined 50,000-character text limit.
- Uniqueness of spell IDs across records.
- Reserved `srd-` ID prefixes and remapping behavior.
- Any additional constraints, transformations, defaults, or cross-field validation that could affect generated payloads.

Identify which constraints can be reliably expressed in standard JSON Schema and which require application-level validation.

Do not assume that every runtime constraint must be reproduced in the downloadable schema.

### 1.5. Damage types

The downloadable schema restricts `damageTypes` to canonical lowercase damage-type values.

The previous agent reported that runtime validation accepts arbitrary non-empty strings.

Verify this behavior, including how unknown damage types are rendered or processed.

Determine whether the canonical enum should remain an intentional generation-specific restriction.

### 1.6. Unknown properties

The previous agent reported that:

- Unknown top-level properties are rejected by the importer.
- Unknown properties inside spell records are silently discarded.
- The downloadable schema does not enforce the top-level restriction.

Verify the exact behavior at every relevant object level, including nested component objects.

Determine whether `additionalProperties: false` should be applied to the envelope, spell records, component objects, or other objects in the generation schema.

Distinguish intentional stricter generation constraints from actual runtime incompatibilities.

### 1.7. Strict Structured Outputs compatibility

The previous agent reported that the downloadable schema is incompatible with OpenAI-style strict Structured Outputs because optional properties are omitted from `required` and objects lack `additionalProperties: false`.

Verify this against current official provider documentation. Do not rely solely on historical assumptions about supported JSON Schema keywords.

Investigate:

- Required properties.
- Nullable representations of optional values.
- `additionalProperties`.
- Supported validation keywords.
- Array and string constraints.
- Whether strict-schema-generated null values would be accepted by the current importer.

Do not change runtime optional fields to nullable fields merely to accommodate an AI provider.

Determine whether the simplest solution is to:

- Retain a provider-neutral AI generation schema and adjust the guide's wording.
- Make the existing schema directly compatible with a clearly identified strict provider, if possible without compromising import compatibility.
- Introduce a separate provider-specific schema only if there is a demonstrated requirement.

Do not claim universal Structured Outputs compatibility without evidence.

### 1.8. Components display override

The previous agent reported that `componentsDisplayOverride` exists in the downloadable schema and runtime implementation but is omitted from the Custom Spells Guide.

Verify:

- Its exact field location.
- Its type and validation constraints.
- Its rendering behavior.
- Whether it is supported for custom spells.
- Whether it is exposed in the in-app editor.
- Whether it is included in import and export.
- Whether it is already documented in the current revised guide.

Also check whether the illustrative JSON example claims to demonstrate every supported property while omitting this field.

Recommend either documenting the field concisely or adjusting the completeness claim, depending on its intended usage.

The illustrative homebrew spell exists to demonstrate JSON structure and supported fields, not balanced spell mechanics. Do not redesign its mechanics.

## 2. Investigate additional inconsistencies

Perform a focused comparison between:

- Runtime validation and normalization.
- The downloadable JSON Schema.
- The current Custom Spells Guide.
- The detailed import documentation.
- `MAIN-spec.md`.
- Existing tests and fixtures.

Identify any additional material inconsistencies that could cause generated JSON to fail import, mislead users, or result in unintended data changes.

Distinguish documentation inaccuracies from actual implementation defects.

Avoid unrelated reviews, stylistic changes, and speculative improvements.

## 3. Verify with tests

Where feasible, use existing tests or non-persistent validation experiments to verify representative payloads.

Include boundary cases covering:

- A minimal valid custom spell.
- The complete illustrative JSON example from the current guide.
- Omitted optional fields.
- Nullable optional fields.
- Omitted, empty, and populated `srdSpellOverrides`.
- An empty `spells` array.
- Unknown envelope, spell, and component properties.
- Duplicate class and subclass entries.
- Duplicate spell IDs.
- Empty and whitespace-only descriptions.
- Maximum-length boundaries.
- Canonical and noncanonical damage types.
- `componentsDisplayOverride`.
- Reserved `srd-` ID prefixes.

Compare the results of JSON Schema validation with the actual runtime importer.

Use the project's existing validation tooling where possible. Do not install unnecessary dependencies or modify persistent application data.

## 4. Recommend a target contract

Based on the verified evidence, recommend the intended purpose and scope of the downloadable schema.

Prefer a single downloadable AI generation schema if that satisfies the application's requirements.

For every proposed difference between the generation schema and runtime validation, explain whether it is:

- An intentional generation-specific restriction.
- An accidental inconsistency.
- A limitation of JSON Schema.
- A provider-specific compatibility requirement.

The primary acceptance criterion is that ordinary schema-valid generated spell payloads should be directly importable, subject to clearly identified application-level constraints that cannot reasonably be represented in the schema.

Keep the existing import behavior and backward compatibility unless there is a separately justified reason to change them.

## 5. Required report

Return a concise but technically complete report containing:

### Verdict

State whether the current downloadable schema and documentation are appropriate for their intended purpose.

### Findings matrix

For every previous and newly identified finding, provide:

- Finding.
- Status: confirmed, partially confirmed, refuted, or intentional.
- Severity.
- Evidence with current file paths and line numbers.
- Actual runtime behavior.
- Recommended action and rationale.

### Verification results

Summarize tests and validation experiments, including discrepancies between schema validation and runtime import.

Explicitly identify anything that could not be verified.

### Recommended changes

Provide a prioritized, minimal set of proposed changes, grouped by affected file.

Distinguish required fixes from optional improvements.

Include exact proposed documentation wording where applicable, keeping the Custom Spells Guide concise.

### Implementation plan

Provide a minimal implementation plan with appropriate regression tests, compatibility considerations, and any remaining architectural decisions that require user approval.

Do not implement the changes yet. Do not modify files. Do not silently resolve contradictory specifications by choosing whichever source is most convenient.

Base all conclusions on the current codebase, verified behavior, and documented requirements.