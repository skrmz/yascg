import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ComponentNotesTarget } from "@/db/active-deck.ts";
import type { ComponentNote } from "@/domain/component-notes.ts";
import { LIMITS } from "@/domain/spells";
import { translateMessage, type MessageDescriptor } from "@/locales/messages.ts";
import { useApp } from "@/state/AppProvider.tsx";
import { Button } from "@/ui/Button.tsx";
import { Dialog, DialogContent } from "@/ui/Dialog.tsx";
import { Input, Label } from "@/ui/Field.tsx";

export interface ComponentNotesSession {
  target: ComponentNotesTarget;
  name: string;
  fields: ("verbal" | "somatic")[];
  initial: ComponentNote;
  original: ComponentNote;
  trigger: HTMLButtonElement | null;
}

export function ComponentNotesDialog({
  session,
  onClose,
}: {
  session: ComponentNotesSession;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { saveComponentNotes } = useApp();
  const id = useId();
  const [draft, setDraft] = useState({ ...session.original, ...session.initial });
  const [error, setError] = useState<MessageDescriptor | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  const editedNotes = () => {
    const notes = { ...session.initial };
    for (const field of session.fields) {
      const original = session.original[field] ?? "";
      const value = draft[field]?.trim() ?? "";
      if (value === (session.initial[field] ?? original)) continue;
      if (!value || value === original) delete notes[field];
      else notes[field] = value;
    }
    return notes;
  };

  const submit = async (value: ComponentNote) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const failure = await saveComponentNotes(session.target, value);
      if (failure) setError(failure);
      else onClose();
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending.current) onClose();
      }}
    >
      <DialogContent
        title={t("details.editNotes")}
        onCloseAutoFocus={(event) => {
          if (session.trigger?.isConnected) {
            event.preventDefault();
            session.trigger.focus();
          }
        }}
        description={t("details.notesDescription", {
          name: session.name,
          language: session.target.language,
        })}
        footer={
          <>
            <Button variant="outline" disabled={busy} onClick={onClose}>
              {t("common.cancel")}
            </Button>
            {Object.keys(session.initial).length > 0 && (
              <Button variant="outline" disabled={busy} onClick={() => void submit({})}>
                {t("details.clearNotes")}
              </Button>
            )}
            <Button form={id} type="submit" disabled={busy}>
              {t("form.save")}
            </Button>
          </>
        }
      >
        <form
          id={id}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(editedNotes());
          }}
        >
          {session.fields.map((field) => (
            <div key={field}>
              <Label htmlFor={`${id}-${field}`}>{t(`form.${field}Description`)}</Label>
              <Input
                id={`${id}-${field}`}
                value={draft[field] ?? ""}
                maxLength={LIMITS.META_MAX}
                disabled={busy}
                onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
              />
            </div>
          ))}
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {translateMessage(t, error)}
            </p>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
