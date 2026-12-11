import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ZodIssue } from "zod";
import { useApp } from "@/state/AppProvider.tsx";
import { createCustomSpellDraft } from "@/db/custom-spells.ts";
import {
  CORE_CLASSES,
  isCoreClass,
  LIMITS,
  SPELL_SCHOOLS,
  spellSchema,
  type CoreClass,
  type Spell,
  type SpellComponents,
  type SpellSchool,
} from "@/domain/spells";
import { classKey, schoolKey } from "@/locales/labels.ts";
import { abbreviationCatalog } from "@/locales/abbreviations.ts";
import {
  transformAbbreviationText,
  type AbbreviationTextMode,
  type SkippedAbbreviation,
} from "@/locales/abbreviation-transform.ts";
import { message, translateMessage, type MessageDescriptor } from "@/locales/messages.ts";
import { Button } from "@/ui/Button.tsx";
import { Checkbox } from "@/ui/Checkbox.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/Collapsible.tsx";
import { Dialog, DialogContent } from "@/ui/Dialog.tsx";
import { FieldError, Input, Label, NativeSelect, Textarea } from "@/ui/Field.tsx";
import { MultiSelect } from "@/ui/MultiSelect.tsx";

export interface CustomSpellFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  spell?: Spell;
  editableCopy?: boolean;
  /**
   * Canonical SRD id of the spell this editable copy was created from. Only the
   * copy flow supplies it.
   */
  sourceSpellId?: string;
  onSaved?: (spell: Spell) => void;
  selectOnSave?: boolean;
}

interface DraftState {
  name: string;
  level: number;
  school: SpellSchool;
  castingTime: string;
  range: string;
  duration: string;
  verbal: boolean;
  verbalDescription: string;
  somatic: boolean;
  somaticDescription: string;
  material: boolean;
  materialDescription: string;
  materialCost: string;
  materialConsumed: boolean;
  concentration: boolean;
  ritual: boolean;
  classes: CoreClass[];
  description: string;
  higherLevels: string;
}

type AbbreviationField =
  | "description"
  | "higherLevels"
  | "castingTime"
  | "range"
  | "duration"
  | "verbalDescription"
  | "somaticDescription"
  | "materialDescription"
  | "materialCost";

const ABBREVIATION_FIELDS: ReadonlyArray<{
  key: AbbreviationField;
  mode: AbbreviationTextMode;
}> = [
  { key: "description", mode: "markdown" },
  { key: "higherLevels", mode: "markdown" },
  { key: "castingTime", mode: "plain" },
  { key: "range", mode: "plain" },
  { key: "duration", mode: "plain" },
  { key: "verbalDescription", mode: "plain" },
  { key: "somaticDescription", mode: "plain" },
  { key: "materialDescription", mode: "plain" },
  { key: "materialCost", mode: "plain" },
];

type DraftAction = "abbreviation" | "shortDescription";

interface UndoSnapshot {
  action: DraftAction;
  values: Partial<DraftState>;
  trustedValues: Partial<DraftState>;
  pairedDescription?: boolean;
}

type ActionStatus =
  | { kind: "abbreviationSuccess"; count: number }
  | { kind: "abbreviationNoMatches" }
  | { kind: "abbreviationUnavailable" }
  | { kind: "abbreviationUndone" }
  | { kind: "shortDescriptionApplied" }
  | { kind: "shortDescriptionNoChange" }
  | { kind: "shortDescriptionUnavailable" }
  | { kind: "shortDescriptionUndone" };

const STATUS_KEYS = {
  abbreviationSuccess: "form.abbreviate.success",
  abbreviationNoMatches: "form.abbreviate.noMatches",
  abbreviationUnavailable: "form.abbreviate.unavailable",
  abbreviationUndone: "form.abbreviate.undone",
  shortDescriptionApplied: "form.shortDescription.applied",
  shortDescriptionNoChange: "form.shortDescription.noChange",
  shortDescriptionUnavailable: "form.shortDescription.unavailable",
  shortDescriptionUndone: "form.shortDescription.undone",
} as const;

function toDraft(spell: Spell): DraftState {
  return {
    name: spell.name,
    level: spell.level,
    school: spell.school,
    castingTime: spell.castingTime,
    range: spell.range,
    duration: spell.duration,
    verbal: spell.components.verbal,
    verbalDescription: spell.components.verbalDescription ?? "",
    somatic: spell.components.somatic,
    somaticDescription: spell.components.somaticDescription ?? "",
    material: spell.components.material,
    materialDescription: spell.components.materialDescription ?? "",
    materialCost: spell.components.materialCost ?? "",
    materialConsumed: spell.components.materialConsumed ?? false,
    concentration: spell.concentration,
    ritual: spell.ritual,
    classes: spell.classes.filter(isCoreClass),
    description: spell.description.join("\n\n"),
    higherLevels: (spell.higherLevels ?? []).join("\n\n"),
  };
}

const EXPOSED_COMPONENT_KEYS = new Set<keyof SpellComponents>([
  "verbal",
  "somatic",
  "material",
  "verbalDescription",
  "somaticDescription",
  "materialDescription",
  "materialCost",
  "materialConsumed",
]);

/** Keeps component fields the form does not expose (e.g. display overrides). */
function unexposedComponents(components: SpellComponents): Partial<SpellComponents> {
  const preserved: Partial<SpellComponents> = {};
  for (const key of Object.keys(components) as Array<keyof SpellComponents>) {
    if (EXPOSED_COMPONENT_KEYS.has(key)) continue;
    (preserved as Record<string, unknown>)[key] = components[key];
  }
  return preserved;
}

function spellFromDraft(base: Spell, draft: DraftState): Spell {
  return {
    ...base,
    name: draft.name.trim(),
    level: draft.level,
    school: draft.school,
    castingTime: draft.castingTime.trim(),
    range: draft.range.trim(),
    duration: draft.duration.trim(),
    components: {
      ...unexposedComponents(base.components),
      verbal: draft.verbal,
      somatic: draft.somatic,
      material: draft.material,
      ...(draft.verbalDescription.trim() !== ""
        ? { verbalDescription: draft.verbalDescription.trim() }
        : {}),
      ...(draft.somaticDescription.trim() !== ""
        ? { somaticDescription: draft.somaticDescription.trim() }
        : {}),
      ...(draft.material && draft.materialDescription.trim() !== ""
        ? { materialDescription: draft.materialDescription.trim() }
        : {}),
      ...(draft.material && draft.materialCost.trim() !== ""
        ? { materialCost: draft.materialCost.trim() }
        : {}),
      ...(draft.material && draft.materialConsumed ? { materialConsumed: true } : {}),
    },
    concentration: draft.concentration,
    ritual: draft.ritual,
    classes: draft.classes,
    description: [draft.description],
    ...(draft.higherLevels.trim() !== ""
      ? { higherLevels: [draft.higherLevels] }
      : { higherLevels: undefined }),
    source: "Custom",
  };
}

function hasManualChanges(
  base: Spell,
  candidate: Spell,
  trustedDraft: DraftState,
  pairedDescription: boolean,
): boolean {
  const initial = toDraft(spellFromDraft(base, toDraft(base)));
  const trusted = toDraft(spellFromDraft(base, trustedDraft));
  const current = toDraft(candidate);
  if (pairedDescription) {
    const sameDescription = (other: DraftState) =>
      current.description === other.description && current.higherLevels === other.higherLevels;
    if (!sameDescription(initial) && !sameDescription(trusted)) return true;
  }
  return (Object.keys(current) as (keyof DraftState)[]).some((key) => {
    const value = JSON.stringify(current[key]);
    return value !== JSON.stringify(initial[key]) && value !== JSON.stringify(trusted[key]);
  });
}

function validationDescriptor(issue: ZodIssue): MessageDescriptor {
  const path = issue.path.map(String).join(".");
  const root = String(issue.path[0] ?? "");
  if (root === "name") {
    return issue.code === "too_big"
      ? message("form.error.name", { max: LIMITS.NAME_MAX })
      : message("form.error.nameRequired");
  }
  if (root === "level") return message("form.error.level");
  if (root === "classes") return message("form.error.classes");
  if (root === "description") return message("form.error.description");
  if (root === "higherLevels") return message("form.error.higherLevels");
  if (root === "castingTime") {
    return message("form.error.castingTime", { max: LIMITS.FREETEXT_MAX });
  }
  if (root === "range") {
    return message("form.error.range", { max: LIMITS.FREETEXT_MAX });
  }
  if (root === "duration") {
    return message("form.error.duration", { max: LIMITS.FREETEXT_MAX });
  }
  if (root === "components" || path.startsWith("components.")) {
    return message("form.error.metaTooLong", { max: LIMITS.META_MAX });
  }
  return message("form.error.generic");
}

export function CustomSpellForm({
  open,
  onOpenChange,
  spell,
  editableCopy = false,
  sourceSpellId,
  onSaved,
  selectOnSave = true,
}: CustomSpellFormProps) {
  const { saveCustomSpell, selectSpell, language, shortDescriptionsByLocale } = useApp();
  const { t } = useTranslation();

  // The live `language` must never reset an open draft: read it through a ref
  // and capture it into session state only when the dialog opens.
  const languageRef = useRef(language);
  languageRef.current = language;

  const [session, setSession] = useState({ language });
  const base = useMemo(
    () => spell ?? createCustomSpellDraft(session.language),
    [spell, session.language],
  );
  const [draft, setDraft] = useState<DraftState>(() => toDraft(base));
  const [trustedDraft, setTrustedDraft] = useState<DraftState>(() => toDraft(base));
  const [errors, setErrors] = useState<Record<string, MessageDescriptor>>({});
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [actionStatus, setActionStatus] = useState<ActionStatus | null>(null);
  const [pendingSave, setPendingSave] = useState<Spell | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const editorSession = useRef(0);
  const saveButton = useRef<HTMLButtonElement>(null);
  const errorText = (field: string): string | undefined =>
    errors[field] ? translateMessage(t, errors[field]) : undefined;

  // Derived on every render (not cached in state) so a sidecar that arrives
  // after the dialog opened enables the action without reopening it. The
  // candidate always comes from the captured session language.
  const shortDescriptionCandidate = useMemo(() => {
    if (!editableCopy || !sourceSpellId) return undefined;
    return shortDescriptionsByLocale?.[session.language]?.get(sourceSpellId);
  }, [editableCopy, sourceSpellId, shortDescriptionsByLocale, session.language]);
  const showShortDescriptionAction = editableCopy && sourceSpellId !== undefined;

  useEffect(() => {
    editorSession.current += 1;
    setPendingSave(null);
    setUndoStack([]);
    setActionStatus(null);
    if (!open) return;
    const nextLanguage = languageRef.current;
    setSession({ language: nextLanguage });
    const initial = toDraft(spell ?? createCustomSpellDraft(nextLanguage));
    setDraft(initial);
    setTrustedDraft(initial);
    setErrors({});
  }, [open, spell]);

  const update = <K extends keyof DraftState>(key: K, value: DraftState[K]) => {
    setDraft((previous) => ({ ...previous, [key]: value }));
  };

  const applyTrustedAction = (
    snapshot: UndoSnapshot,
    changedValues: Partial<DraftState>,
    trustedChanges: Partial<DraftState>,
  ) => {
    setDraft((previous) => ({ ...previous, ...changedValues }));
    setTrustedDraft((previous) => ({ ...previous, ...trustedChanges }));
    setUndoStack((previous) => [...previous, snapshot]);
  };

  const onAbbreviate = () => {
    const locale = session.language;
    if (!abbreviationCatalog(locale)) {
      setActionStatus({ kind: "abbreviationUnavailable" });
      return;
    }

    const changedValues: Partial<DraftState> = {};
    const snapshot: Partial<DraftState> = {};
    const trustedValues: Partial<DraftState> = {};
    const trustedChanges: Partial<DraftState> = {};
    const skipped: SkippedAbbreviation[] = [];
    let changedFields = 0;
    let appliedCount = 0;

    for (const { key, mode } of ABBREVIATION_FIELDS) {
      const result = transformAbbreviationText(draft[key], { locale, mode });
      skipped.push(...result.skipped);
      if (!result.changed) continue;
      changedValues[key] = result.text;
      snapshot[key] = draft[key];
      trustedValues[key] = trustedDraft[key];
      trustedChanges[key] = transformAbbreviationText(trustedDraft[key], { locale, mode }).text;
      changedFields += 1;
      appliedCount += result.applied.reduce((total, entry) => total + entry.count, 0);
    }

    if (changedFields === 0) {
      setActionStatus({ kind: "abbreviationNoMatches" });
      return;
    }

    applyTrustedAction(
      { action: "abbreviation", values: snapshot, trustedValues },
      changedValues,
      trustedChanges,
    );
    setActionStatus({ kind: "abbreviationSuccess", count: appliedCount });
    if (import.meta.env.DEV && skipped.length > 0) {
      console.debug("[abbreviation]", { skipped });
    }
  };

  const onApplyShortDescription = () => {
    const candidate = shortDescriptionCandidate;
    if (!candidate) {
      setActionStatus({ kind: "shortDescriptionUnavailable" });
      return;
    }

    const changedValues: Partial<DraftState> = {};
    const snapshot: Partial<DraftState> = {};
    if (draft.description !== candidate.description) {
      changedValues.description = candidate.description;
      snapshot.description = draft.description;
    }
    const higherLevels = candidate.higherLevels;
    if (
      higherLevels !== undefined &&
      higherLevels.trim() !== "" &&
      draft.higherLevels !== higherLevels
    ) {
      changedValues.higherLevels = higherLevels;
      snapshot.higherLevels = draft.higherLevels;
    }

    if (Object.keys(changedValues).length === 0) {
      setActionStatus({ kind: "shortDescriptionNoChange" });
      return;
    }

    const trustedValues: Partial<DraftState> = {};
    if (changedValues.description !== undefined)
      trustedValues.description = trustedDraft.description;
    if (changedValues.higherLevels !== undefined)
      trustedValues.higherLevels = trustedDraft.higherLevels;
    applyTrustedAction(
      {
        action: "shortDescription",
        values: snapshot,
        trustedValues,
        pairedDescription: Boolean(higherLevels?.trim()),
      },
      changedValues,
      changedValues,
    );
    setActionStatus({ kind: "shortDescriptionApplied" });
  };

  const topSnapshot = undoStack[undoStack.length - 1];
  const undoLabel =
    topSnapshot?.action === "shortDescription"
      ? t("form.shortDescription.undo")
      : t("form.abbreviate.undo");

  const onUndo = () => {
    if (!topSnapshot) return;
    setDraft((previous) => ({ ...previous, ...topSnapshot.values }));
    setTrustedDraft((previous) => ({ ...previous, ...topSnapshot.trustedValues }));
    setUndoStack((previous) => previous.slice(0, -1));
    setActionStatus(
      topSnapshot.action === "shortDescription"
        ? { kind: "shortDescriptionUndone" }
        : { kind: "abbreviationUndone" },
    );
  };

  const actionStatusText =
    actionStatus === null
      ? null
      : actionStatus.kind === "abbreviationSuccess"
        ? t(STATUS_KEYS.abbreviationSuccess, { count: actionStatus.count })
        : t(STATUS_KEYS[actionStatus.kind]);

  const commit = async (candidate: Spell) => {
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setPendingSave(null);
    const sessionId = editorSession.current;
    try {
      const saved =
        spell?.mechanics && !editableCopy
          ? await saveCustomSpell(candidate, spell)
          : await saveCustomSpell(candidate);
      if (!saved || editorSession.current !== sessionId) return;
      if (selectOnSave) selectSpell(saved.id);
      onOpenChange(false);
      onSaved?.(saved);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const onSubmit = () => {
    if (submitting.current || pendingSave) return;
    const candidate = spellFromDraft(base, draft);

    const nextErrors: Record<string, MessageDescriptor> = {};
    const maxLength = LIMITS.FREETEXT_MAX;
    if (draft.castingTime.trim().length > maxLength) {
      nextErrors.castingTime = message("form.error.castingTime", { max: maxLength });
    }
    if (draft.range.trim().length > maxLength) {
      nextErrors.range = message("form.error.range", { max: maxLength });
    }
    if (draft.duration.trim().length > maxLength) {
      nextErrors.duration = message("form.error.duration", { max: maxLength });
    }
    const parsed = spellSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) nextErrors[key] = validationDescriptor(issue);
      }
    }
    setErrors(nextErrors);
    if (!parsed.success || Object.keys(nextErrors).length > 0) return;
    if (
      parsed.data.mechanics &&
      hasManualChanges(
        base,
        parsed.data,
        trustedDraft,
        undoStack.some((entry) => entry.pairedDescription),
      )
    ) {
      const withoutMechanics = { ...parsed.data };
      delete withoutMechanics.mechanics;
      setPendingSave(withoutMechanics);
      return;
    }
    void commit(parsed.data);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          title={t(editableCopy ? "form.title.copy" : spell ? "form.title.edit" : "form.title.new")}
          description={t(editableCopy ? "form.descriptionCopy" : "form.description")}
          className="w-[min(92vw,42rem)]"
          footer={
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button ref={saveButton} disabled={saving} onClick={onSubmit}>
                {t("form.save")}
              </Button>
            </>
          }
        >
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={onAbbreviate}>
              {t("form.abbreviate.action")}
            </Button>
            {showShortDescriptionAction ? (
              <Button
                type="button"
                variant="outline"
                disabled={shortDescriptionCandidate === undefined}
                {...(shortDescriptionCandidate === undefined
                  ? { "aria-describedby": "cs-short-description-hint" }
                  : {})}
                onClick={onApplyShortDescription}
              >
                {t("form.shortDescription.action")}
              </Button>
            ) : null}
            {showShortDescriptionAction && shortDescriptionCandidate === undefined ? (
              <span id="cs-short-description-hint" className="text-xs text-muted-foreground">
                {t("form.shortDescription.hint")}
              </span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={undoStack.length === 0}
              aria-describedby="cs-abbreviation-undo-hint"
              onClick={onUndo}
            >
              {undoLabel}
            </Button>
            <span id="cs-abbreviation-undo-hint" className="text-xs text-muted-foreground">
              {t("form.abbreviate.undoHint")}
            </span>
            {actionStatusText ? (
              <p role="status" aria-live="polite" className="basis-full text-sm">
                {actionStatusText}
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label htmlFor="cs-name">{t("form.name")}</Label>
              <Input
                id="cs-name"
                value={draft.name}
                onChange={(event) => update("name", event.target.value)}
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError>{errorText("name")}</FieldError>
            </div>
            <div>
              <Label htmlFor="cs-level">{t("form.level")}</Label>
              <Input
                id="cs-level"
                type="number"
                min={0}
                max={9}
                value={draft.level}
                onChange={(event) => update("level", Number(event.target.value))}
                aria-invalid={Boolean(errors.level)}
              />
              <FieldError>{errorText("level")}</FieldError>
            </div>
            <div>
              <Label htmlFor="cs-school">{t("form.school")}</Label>
              <NativeSelect
                id="cs-school"
                value={draft.school}
                onChange={(event) => update("school", event.target.value as SpellSchool)}
              >
                {SPELL_SCHOOLS.map((school) => (
                  <option key={school} value={school}>
                    {t(schoolKey(school))}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div>
              <Label htmlFor="cs-casting">{t("spell.metadata.castingTime")}</Label>
              <Input
                id="cs-casting"
                value={draft.castingTime}
                placeholder={t("form.placeholder.castingTime")}
                onChange={(event) => update("castingTime", event.target.value)}
                aria-invalid={Boolean(errors.castingTime)}
              />
              <FieldError>{errorText("castingTime")}</FieldError>
            </div>
            <div>
              <Label htmlFor="cs-range">{t("spell.metadata.range")}</Label>
              <Input
                id="cs-range"
                value={draft.range}
                placeholder={t("form.placeholder.range")}
                onChange={(event) => update("range", event.target.value)}
                aria-invalid={Boolean(errors.range)}
              />
              <FieldError>{errorText("range")}</FieldError>
            </div>
            <div>
              <Label htmlFor="cs-duration">{t("spell.metadata.duration")}</Label>
              <Input
                id="cs-duration"
                value={draft.duration}
                placeholder={t("form.placeholder.duration")}
                onChange={(event) => update("duration", event.target.value)}
                aria-invalid={Boolean(errors.duration)}
              />
              <FieldError>{errorText("duration")}</FieldError>
            </div>
            <div className="flex items-end gap-3">
              <Checkbox
                label={t("spell.flag.concentration")}
                checked={draft.concentration}

                onChange={(event) => update("concentration", event.target.checked)}
              />
              <Checkbox
                label={t("spell.flag.ritual")}
                checked={draft.ritual}

                onChange={(event) => update("ritual", event.target.checked)}
              />
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-3">
              <Checkbox
                label={t("form.verbal")}
                checked={draft.verbal}

                onChange={(event) => update("verbal", event.target.checked)}
              />
              <Checkbox
                label={t("form.somatic")}
                checked={draft.somatic}

                onChange={(event) => update("somatic", event.target.checked)}
              />
              <Checkbox
                label={t("form.material")}
                checked={draft.material}

                onChange={(event) => update("material", event.target.checked)}
              />
            </div>
            {draft.verbal ? (
              <div className="col-span-2">
                <Label htmlFor="cs-verbal-desc">{t("form.verbalDescription")}</Label>
                <Input
                  id="cs-verbal-desc"
                  value={draft.verbalDescription}
                  maxLength={LIMITS.META_MAX}
                  onChange={(event) => update("verbalDescription", event.target.value)}
                />
              </div>
            ) : null}
            {draft.somatic ? (
              <div className="col-span-2">
                <Label htmlFor="cs-somatic-desc">{t("form.somaticDescription")}</Label>
                <Input
                  id="cs-somatic-desc"
                  value={draft.somaticDescription}
                  maxLength={LIMITS.META_MAX}
                  onChange={(event) => update("somaticDescription", event.target.value)}
                />
              </div>
            ) : null}
            {draft.material ? (
              <div className="col-span-2 space-y-2">
                <div>
                  <Label htmlFor="cs-material">{t("form.materialDescription")}</Label>
                  <Input
                    id="cs-material"
                    value={draft.materialDescription}
                    maxLength={LIMITS.META_MAX}

                    onChange={(event) => update("materialDescription", event.target.value)}
                  />
                </div>
                <Collapsible defaultOpen={false}>
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm">
                      {t("form.advanced")}
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <div className="space-y-3 pt-2">
                      <div>
                        <Label htmlFor="cs-material-cost">{t("form.materialCost")}</Label>
                        <Input
                          id="cs-material-cost"
                          value={draft.materialCost}
                          maxLength={LIMITS.META_MAX}

                          onChange={(event) => update("materialCost", event.target.value)}
                        />
                      </div>
                      <Checkbox
                        label={t("form.materialConsumed")}
                        checked={draft.materialConsumed}

                        onChange={(event) => update("materialConsumed", event.target.checked)}
                      />
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            ) : null}
            <div className="col-span-2">
              <Label>{t("form.classes")}</Label>
              <MultiSelect<CoreClass>
                aria-label={t("form.classes")}
                allLabel={t("form.classesNone")}
                options={CORE_CLASSES}
                selected={draft.classes}
                onChange={(classes) => update("classes", classes)}
                getLabel={(cls) => {
                  const key = classKey(cls);
                  return key ? t(key) : cls;
                }}
              />
              <FieldError>{errorText("classes")}</FieldError>
            </div>
            <div className="col-span-2">
              <Label htmlFor="cs-description">{t("form.descriptionField")}</Label>
              <Textarea
                id="cs-description"
                rows={6}
                value={draft.description}

                onChange={(event) => update("description", event.target.value)}
              />
              <FieldError>{errorText("description")}</FieldError>
            </div>
            <div className="col-span-2">
              <Label htmlFor="cs-higher">{t("form.higherLevels")}</Label>
              <Textarea
                id="cs-higher"
                rows={3}
                value={draft.higherLevels}

                onChange={(event) => update("higherLevels", event.target.value)}
              />
              <FieldError>{errorText("higherLevels")}</FieldError>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={open && pendingSave !== null}
        onOpenChange={(next) => !next && setPendingSave(null)}
      >
        <DialogContent
          title={t("form.removeMechanics.title")}
          description={t("form.removeMechanics.description")}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            saveButton.current?.focus();
          }}
          footer={
            <>
              <Button variant="outline" onClick={() => setPendingSave(null)}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => pendingSave && void commit(pendingSave)}>
                {t("form.removeMechanics.confirm")}
              </Button>
            </>
          }
        />
      </Dialog>
    </>
  );
}
