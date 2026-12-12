import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Eye, MoreHorizontal, PenLine, Plus, SquarePen, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/state/AppProvider.tsx";
import { resolveContentLanguage } from "@/content-language.ts";
import { CardView } from "@/cards/Card.tsx";
import { useCardFit, AUTO_SHRINK_MIN_PT } from "@/cards/fit.tsx";
import { LIMITS, type Spell } from "@/domain/spells";
import type { DeckIdentity } from "@/db/active-deck.ts";
import { createCustomSpellCopy } from "@/db/custom-spells.ts";
import { message, translateMessage, type MessageDescriptor } from "@/locales/messages.ts";
import { Button } from "@/ui/Button.tsx";
import { Tooltip, TooltipProvider } from "@/ui/Tooltip.tsx";
import { useWorkspaceMode } from "@/components/workspace-layout.ts";
import { SourceBadge } from "@/ui/Badge.tsx";
import { Dialog, DialogContent } from "@/ui/Dialog.tsx";
import type { ComponentNotesSession } from "./ComponentNotesDialog.tsx";
import { CustomSpellForm } from "./CustomSpellForm.tsx";
import { SpellDetailsDialog } from "./SpellDetailsDialog.tsx";
import { PreviewFrame, PreviewScale, type PreviewScaleMode } from "./PreviewFrame.tsx";
import { CardAppearance } from "./CardAppearance.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/ui/DropdownMenu.tsx";

interface CopyDraftFlow {
  draft: Spell;
  sourceSpellId: string;
  entryId: string;
  expectedRevision: number;
  deckIdentity: DeckIdentity;
}

interface CopyConfirmationFlow {
  copy: Spell;
  sourceSpellId: string;
  entryId: string;
  expectedRevision: number;
  deckIdentity: DeckIdentity;
  error: MessageDescriptor | null;
  retryable: boolean;
}

// Room for both labeled buttons, four icon buttons, gaps, and header padding.
const INLINE_ACTIONS_MIN_WIDTH = 352;

export function DetailsPane({
  previewActive = true,
  appearanceRequest,
  onEditComponentNotes,
}: {
  previewActive?: boolean;
  appearanceRequest?: number;
  onEditComponentNotes: (session: ComponentNotesSession) => void;
}) {
  const { t } = useTranslation();
  const isWide = useWorkspaceMode() === "wide";
  const paneRef = useRef<HTMLElement>(null);
  const [inlineActions, setInlineActions] = useState(false);
  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const menuInput = window.matchMedia("(hover: none), (pointer: coarse)");
    const update = () => {
      const width = pane.clientWidth;
      setInlineActions(
        !menuInput.matches && (width > 0 ? width >= INLINE_ACTIONS_MIN_WIDTH : isWide),
      );
    };
    update();
    menuInput.addEventListener("change", update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (observer) observer.observe(pane);
    else window.addEventListener("resize", update);
    return () => {
      menuInput.removeEventListener("change", update);
      if (observer) observer.disconnect();
      else window.removeEventListener("resize", update);
    };
  }, [isWide]);

  return (
    <section
      ref={paneRef}
      className="flex h-full min-h-0 flex-col overflow-auto"
      aria-label={t("details.title")}
    >
      <SpellPreview
        previewActive={previewActive}
        inlineActions={inlineActions}
        onEditComponentNotes={onEditComponentNotes}
      />
      <div className="shrink-0">
        <CardAppearance openRequest={appearanceRequest} />
      </div>
    </section>
  );
}

function SpellPreview({
  previewActive,
  inlineActions,
  onEditComponentNotes,
}: {
  previewActive: boolean;
  inlineActions: boolean;
  onEditComponentNotes: (session: ComponentNotesSession) => void;
}) {
  const {
    selectedSpell,
    selectedSpellId,
    selectedDeckEntry: deckEntry,
    selectedLibrarySpell,
    collectionGeneration,
    activeDeck,
    language,
    cardDesign,
    cardBackground,
    addSpellToDeck,
    duplicateSpell,
    deleteSpell,
    selectSpell,
    replaceDeckEntryWithCopy,
    canUndo,
    undoDelete,
  } = useApp();
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [detailsSpellId, setDetailsSpellId] = useState<string | null>(null);
  const [copyDraft, setCopyDraft] = useState<CopyDraftFlow | null>(null);
  const [copyConfirmation, setCopyConfirmation] = useState<CopyConfirmationFlow | null>(null);
  const [replacing, setReplacing] = useState(false);
  // Owned here so switching spells, which briefly unmounts the preview while
  // the card is measured, keeps the chosen scale mode.
  const [previewMode, setPreviewMode] = useState<PreviewScaleMode>("physical");
  const copyDraftRef = useRef<CopyDraftFlow | null>(null);
  const replacingRef = useRef(false);
  const notesButton = useRef<HTMLButtonElement>(null);
  const actionsButton = useRef<HTMLButtonElement>(null);

  const matchingEntry =
    deckEntry ?? activeDeck?.entries.find((entry) => entry.spellId === selectedSpell?.id);
  const fitMode = matchingEntry?.fitMode ?? "auto";

  const fit = useCardFit({
    spell: selectedSpell,
    fitMode,
    language,
    design: cardDesign,
    enabled: previewActive,
  });
  const previewReady =
    fit.result !== null && (cardDesign !== "compact" || fit.presentation !== null);

  useEffect(() => {
    setDetailsSpellId(null);
  }, [selectedSpell?.id, deckEntry?.entryId]);

  // Keep the captured flow available to `onSaved`, which runs after the form
  // closes, but discard it once neither the editor nor the confirmation is open.
  useEffect(() => {
    if (copyDraft === null && copyConfirmation === null) copyDraftRef.current = null;
  }, [copyDraft, copyConfirmation]);

  const closeCopyConfirmation = () => {
    if (!copyConfirmation) return;
    selectSpell(copyConfirmation.copy.id);
    toast.info(t("details.copySavedDeckUnchanged"));
    setCopyConfirmation(null);
  };

  const attemptReplace = async () => {
    const confirmation = copyConfirmation;
    if (!confirmation || replacingRef.current) return;
    replacingRef.current = true;
    setReplacing(true);
    setCopyConfirmation((previous) => (previous ? { ...previous, error: null } : previous));
    try {
      const result = await replaceDeckEntryWithCopy(
        confirmation.expectedRevision,
        confirmation.deckIdentity,
        confirmation.entryId,
        confirmation.sourceSpellId,
        {
          id: confirmation.copy.id,
          name: confirmation.copy.name,
          source: confirmation.copy.source,
        },
      );
      switch (result.status) {
        case "replaced":
          selectSpell(confirmation.copy.id, confirmation.entryId);
          toast.success(t("details.copyReplaceSuccess"));
          setCopyConfirmation(null);
          break;
        case "conflict":
          setCopyConfirmation((previous) =>
            previous
              ? {
                  ...previous,
                  expectedRevision: result.actualRevision,
                  error: message("details.copyReplaceConflict"),
                }
              : previous,
          );
          break;
        case "deck-changed":
          setCopyConfirmation((previous) =>
            previous
              ? { ...previous, error: message("details.copyReplaceDeckChanged"), retryable: false }
              : previous,
          );
          break;
        case "missing":
          setCopyConfirmation((previous) =>
            previous ? { ...previous, error: message("details.copyReplaceMissing") } : previous,
          );
          break;
        case "duplicate":
          setCopyConfirmation((previous) =>
            previous ? { ...previous, error: message("details.copyReplaceDuplicate") } : previous,
          );
          break;
        case "error":
          setCopyConfirmation((previous) =>
            previous ? { ...previous, error: message("details.copyReplaceError") } : previous,
          );
          break;
      }
    } finally {
      replacingRef.current = false;
      setReplacing(false);
    }
  };

  const copyConfirmationDialog = (
    <Dialog
      open={copyConfirmation !== null}
      onOpenChange={(open) => {
        if (!open) closeCopyConfirmation();
      }}
    >
      {copyConfirmation ? (
        <DialogContent
          title={t("details.copyReplaceTitle", { name: copyConfirmation.copy.name })}
          description={t("details.copyReplaceDescription", { name: copyConfirmation.copy.name })}
          footer={
            <>
              <Button variant="outline" onClick={closeCopyConfirmation}>
                {t("common.cancel")}
              </Button>
              {copyConfirmation.error === null || copyConfirmation.retryable ? (
                <Button onClick={() => void attemptReplace()} disabled={replacing}>
                  {copyConfirmation.error === null
                    ? t("details.copyReplaceConfirm")
                    : t("details.copyReplaceRetry")}
                </Button>
              ) : null}
            </>
          }
        >
          {copyConfirmation.error ? (
            <p className="rounded border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">
              {translateMessage(t, copyConfirmation.error)}
            </p>
          ) : null}
        </DialogContent>
      ) : null}
    </Dialog>
  );

  if (!selectedSpell) {
    return (
      <>
        <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {t(selectedSpellId ? "details.unavailable" : "details.empty")}
          </p>
          {canUndo ? (
            <Button variant="outline" size="sm" onClick={() => void undoDelete()}>
              {t("details.undoDelete")}
            </Button>
          ) : null}
        </div>
        {copyConfirmationDialog}
      </>
    );
  }

  const spell = selectedSpell;
  const isCustom = spell.source === "Custom";
  const canCreateEditableCopy = spell.source === "SRD-5.2.1" && matchingEntry !== undefined;
  const noteFields = (["verbal", "somatic"] as const).filter((field) => spell.components[field]);
  const canEditNotes = deckEntry !== undefined && noteFields.length > 0;
  const editNotes = () => {
    if (!activeDeck || !deckEntry || !selectedLibrarySpell) return;
    const { verbalDescription, somaticDescription } = selectedLibrarySpell.components;
    onEditComponentNotes({
      name: spell.name,
      initial: deckEntry.componentNotes?.[language] ?? {},
      original: { verbal: verbalDescription, somatic: somaticDescription },
      fields: noteFields,
      trigger: inlineActions ? notesButton.current : actionsButton.current,
      target: {
        generation: collectionGeneration,
        revision: activeDeck.revision,
        entryId: deckEntry.entryId,
        spellId: spell.id,
        language,
      },
    });
  };
  const copyLabel = t(isCustom ? "details.duplicate" : "details.createEditableCopy");
  const copySpell = () => {
    if (isCustom) void duplicateSpell(spell.id);
    else startCopy();
  };
  const contentLanguage = resolveContentLanguage(spell, language);
  const detailsOpen = detailsSpellId !== null && detailsSpellId === spell.id;
  const openDetails = () => setDetailsSpellId(spell.id);
  const onAdd = async () => {
    const result = await addSpellToDeck(spell);
    if (result === "duplicate") {
      toast.info(t("library.toast.alreadyTitle"), {
        description: t("library.toast.alreadyDescription", { name: spell.name }),
      });
    }
  };

  const startCopy = () => {
    if (!activeDeck || !matchingEntry || !selectedLibrarySpell || spell.source !== "SRD-5.2.1")
      return;
    const flow: CopyDraftFlow = {
      draft: createCustomSpellCopy(selectedLibrarySpell),
      sourceSpellId: spell.id,
      entryId: matchingEntry.entryId,
      expectedRevision: activeDeck.revision,
      deckIdentity: {
        name: activeDeck.name,
        ...(activeDeck.savedDeckId === undefined ? {} : { savedDeckId: activeDeck.savedDeckId }),
      },
    };
    copyDraftRef.current = flow;
    setCopyDraft(flow);
  };

  const onCopySaved = (saved: Spell) => {
    const flow = copyDraftRef.current;
    setCopyDraft(null);
    if (!flow) return;
    setCopyConfirmation({
      copy: saved,
      sourceSpellId: flow.sourceSpellId,
      entryId: flow.entryId,
      expectedRevision: flow.expectedRevision,
      deckIdentity: flow.deckIdentity,
      error: null,
      retryable: true,
    });
  };

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2
            lang={contentLanguage}
            className="min-w-0 font-semibold text-foreground [overflow-wrap:anywhere]"
          >
            {spell.name}
          </h2>
          <SourceBadge
            source={spell.source}
            sourceLabel={spell.sourceLabel}
            overridden={spell.overridden}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button size="sm" disabled={activeDeck === null} onClick={() => void onAdd()}>
            <Plus size={16} aria-hidden="true" />
            {t("details.add")}
          </Button>
          <Button variant="outline" size="sm" onClick={openDetails} aria-label={t("details.show")}>
            <Eye size={16} aria-hidden="true" />
            {t("details.show")}
          </Button>
          {inlineActions ? (
            <TooltipProvider delayDuration={200}>
              {canEditNotes && (
                <Tooltip
                  label={t("details.editNotes")}
                  contentClassName="[@media(hover:none)]:hidden"
                >
                  <Button
                    size="icon"
                    variant="ghost"
                    ref={notesButton}
                    aria-label={t("details.editNotes")}
                    onClick={editNotes}
                  >
                    <PenLine size={16} aria-hidden="true" />
                  </Button>
                </Tooltip>
              )}
              {(canCreateEditableCopy || isCustom) && (
                <Tooltip label={copyLabel} contentClassName="[@media(hover:none)]:hidden">
                  <Button size="icon" variant="ghost" aria-label={copyLabel} onClick={copySpell}>
                    <Copy size={16} aria-hidden="true" />
                  </Button>
                </Tooltip>
              )}
              {isCustom && (
                <>
                  <Tooltip label={t("details.edit")} contentClassName="[@media(hover:none)]:hidden">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t("details.edit")}
                      onClick={() => setEditing(true)}
                    >
                      <SquarePen size={16} aria-hidden="true" />
                    </Button>
                  </Tooltip>
                  <Tooltip
                    label={t("details.delete")}
                    contentClassName="[@media(hover:none)]:hidden"
                  >
                    <Button
                      size="icon"
                      variant="ghost"
                      className="text-red-300 hover:bg-red-500/10 hover:text-red-200"
                      aria-label={t("details.delete")}
                      onClick={() => setConfirmDelete(true)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </Tooltip>
                </>
              )}
            </TooltipProvider>
          ) : isCustom || canEditNotes || canCreateEditableCopy ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  ref={actionsButton}
                  size="icon"
                  variant="ghost"
                  aria-label={t("details.actions")}
                >
                  <MoreHorizontal size={16} aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {canEditNotes && (
                  <DropdownMenuItem onSelect={editNotes}>{t("details.editNotes")}</DropdownMenuItem>
                )}
                {(canCreateEditableCopy || isCustom) && (
                  <DropdownMenuItem onSelect={copySpell}>{copyLabel}</DropdownMenuItem>
                )}
                {isCustom && (
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    {t("details.edit")}
                  </DropdownMenuItem>
                )}
                {isCustom && (
                  <DropdownMenuItem
                    className="text-red-300"
                    onSelect={() => setConfirmDelete(true)}
                  >
                    {t("details.delete")}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      <div className="shrink-0 p-3">
        <div className="space-y-1">
          {fit.error ? (
            <p className="rounded border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">
              {t("details.fitError")}
            </p>
          ) : null}
          {fit.result?.truncated ? (
            <p className="rounded border border-amber-400/30 bg-amber-400/10 p-2 text-xs text-amber-300">
              {t("details.truncated", { min: AUTO_SHRINK_MIN_PT })}
            </p>
          ) : null}
          {fit.result?.overflow ? (
            <p className="rounded border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-300">
              {fit.result.overflowReason === "table"
                ? t("details.tableOverflow")
                : fit.result.overflowReason === "notes"
                  ? t("details.notesOverflow")
                  : t("details.overflow", { max: LIMITS.CONTINUATION_CARDS_MAX })}
            </p>
          ) : null}
        </div>
        {previewReady && fit.result ? (
          <>
            <div className="app-no-print mb-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              {!fit.result.overflow && (
                <p className="text-xs text-muted-foreground">
                  {t("details.cardCount", {
                    count: fit.result.pages.length,
                    font: fit.result.fontPt,
                  })}
                </p>
              )}
              <PreviewScale mode={previewMode} onModeChange={setPreviewMode} />
            </div>
            <PreviewFrame mode={previewMode}>
              {fit.result.pages.map((pageBlocks, index) => (
                <CardView
                  key={`${spell.id}-${index}`}
                  spell={spell}
                  blocks={pageBlocks}
                  cardIndex={index + 1}
                  cardCount={fit.result!.pages.length}
                  fontPt={fit.result!.fontPt}
                  contentLanguage={contentLanguage}
                  design={cardDesign}
                  background={cardBackground}
                  presentation={fit.presentation ?? undefined}
                  className="card-preview-page animate-reveal-subtle"
                />
              ))}
            </PreviewFrame>
          </>
        ) : (
          <div className="rounded border border-dashed border-input p-4 text-xs text-muted-foreground">
            {t("details.measuring")}
          </div>
        )}
      </div>

      <SpellDetailsDialog
        spell={spell}
        open={detailsOpen}
        onOpenChange={(open) => setDetailsSpellId(open ? spell.id : null)}
        datasetLanguage={language}
      />

      {selectedLibrarySpell?.source === "Custom" && (
        <CustomSpellForm open={editing} onOpenChange={setEditing} spell={selectedLibrarySpell} />
      )}

      <CustomSpellForm
        open={copyDraft !== null}
        onOpenChange={(open) => {
          if (!open) setCopyDraft(null);
        }}
        spell={copyDraft?.draft}
        editableCopy
        sourceSpellId={copyDraft?.sourceSpellId}
        selectOnSave={false}
        onSaved={onCopySaved}
      />

      {copyConfirmationDialog}

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent
          title={t("details.deleteTitle", { name: spell.name })}
          description={t("details.deleteDescription")}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmDelete(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  void deleteSpell(spell.id);
                  setConfirmDelete(false);
                }}
              >
                {t("details.deleteConfirm")}
              </Button>
            </>
          }
        />
      </Dialog>
      {fit.measureLayer}
    </>
  );
}
