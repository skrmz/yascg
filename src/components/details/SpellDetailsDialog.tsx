import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SUMMARY_COLUMNS, summaryText } from "@/components/deck/table/mechanics.ts";
import { resolveContentLanguage } from "@/content-language.ts";
import type { Spell } from "@/domain/spells";
import { levelLabelKey, schoolKey } from "@/locales/labels.ts";
import { Button } from "@/ui/Button.tsx";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui/Collapsible.tsx";
import { Dialog, DialogContent } from "@/ui/Dialog.tsx";
import { SpellDetailsContent } from "./SpellDetailsContent.tsx";

export interface SpellDetailsDialogProps {
  spell: Spell;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  datasetLanguage?: string;
  onCloseAutoFocus?: (event: Event) => void;
  onOpenPreview?: () => void;
}

export function SpellDetailsDialog({
  spell,
  open,
  onOpenChange,
  datasetLanguage,
  onCloseAutoFocus,
  onOpenPreview,
}: SpellDetailsDialogProps) {
  const { t } = useTranslation();
  const levelLabel = t(levelLabelKey(spell.level), { level: spell.level });
  const contentLanguage = datasetLanguage
    ? resolveContentLanguage(spell, datasetLanguage)
    : undefined;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={spell.name}
        titleLang={contentLanguage}
        description={`${levelLabel} \u00b7 ${t(schoolKey(spell.school))}`}
        closeLabel={t("details.close")}
        onCloseAutoFocus={onCloseAutoFocus}
        className="app-no-print flex max-h-[85vh] w-[min(94vw,48rem)] flex-col overflow-hidden"
        bodyClassName="min-h-0 overflow-y-auto pr-1"
        footer={
          onOpenPreview ? (
            <Button onClick={onOpenPreview}>{t("details.openPreview")}</Button>
          ) : undefined
        }
      >
        <SpellDetailsContent spell={spell} datasetLanguage={datasetLanguage} />
        <Collapsible className="mt-4 border-t border-border pt-2">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="group w-full justify-between"
            >
              {t("details.mechanicsSummary")}
              <ChevronDown
                size={15}
                aria-hidden="true"
                className="transition-transform group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-2">
            <dl className="deck-table-summary-details grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-x-4 gap-y-1">
              {SUMMARY_COLUMNS.map((column) => (
                <div key={column}>
                  <dt className="font-semibold">{t(`deckTable.column.${column}`)}</dt>
                  <dd className="mt-[0.2rem] whitespace-pre-line [overflow-wrap:anywhere]">
                    {summaryText(spell, column, t, true)}
                  </dd>
                </div>
              ))}
            </dl>
          </CollapsibleContent>
        </Collapsible>
      </DialogContent>
    </Dialog>
  );
}
