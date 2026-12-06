import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent } from "@/ui/Dialog.tsx";

export const SRD_ATTRIBUTION =
  "This work includes material from the System Reference Document 5.2.1 (\u201cSRD 5.2.1\u201d) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/.";

const SRD_URL_PATTERN = /(https:\/\/\S+)/g;
const URL_WITH_PUNCTUATION = /^(https:\/\/\S+?)([.,;:]*)$/;

const FEATURE_KEYS = [
  "about.features.library",
  "about.features.customSpells",
  "about.features.decks",
  "about.features.cardDesigns",
  "about.features.printing",
  "about.features.offline",
] as const;

const LINK_CLASS =
  "underline underline-offset-2 hover:text-primary/80 focus-visible:outline-2 focus-visible:outline-ring";

function SrdAttributionText() {
  return (
    <>
      {SRD_ATTRIBUTION.split(SRD_URL_PATTERN).map((part, index) => {
        const match = URL_WITH_PUNCTUATION.exec(part);
        if (!match) return <Fragment key={index}>{part}</Fragment>;
        return (
          <Fragment key={index}>
            <a href={match[1]} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
              {match[1]}
            </a>
            {match[2]}
          </Fragment>
        );
      })}
    </>
  );
}

export function AboutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("about.title")}>
        <div className="space-y-3">
          <p>{t("about.description")}</p>
          <ul className="list-disc space-y-1 pl-5">
            {FEATURE_KEYS.map((key) => (
              <li key={key}>{t(key)}</li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{t("about.contentNotice")}</p>
          <p
            lang="en"
            className="rounded border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground"
          >
            <SrdAttributionText />
          </p>
          <p className="text-xs text-muted-foreground">{t("about.localData")}</p>
          <p className="text-xs text-muted-foreground">{t("about.disclaimer")}</p>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>© skaramuz</span>
            <dl className="flex items-center gap-2">
              <dt className="sr-only">Version</dt>
              <dd>v{__APP_VERSION__}</dd>
              <span aria-hidden="true">·</span>
              <dt className="sr-only">Commit</dt>
              <dd>
                <code>{__APP_COMMIT__}</code>
              </dd>
            </dl>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
