import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { ExplorationRun } from '@rezics/document/atlas';
import { FormActions, FormFields } from '@rezics/ui/form-layout';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import {
  emptyRun,
  fields,
  markTarget,
  saveRun,
  selectRun,
  type RunField,
  type RunLabels,
} from './progress-model';
import { currentAtlasSession } from './api';
import type { NoteDraft, NoteEdit } from './progress-drafts';
import type { ProgressSession } from './progress-session';

export const action = 'ui-control-sm';
export const links =
  'ui-touch-target inline-flex min-h-9 items-center text-sm font-medium underline-offset-4 hover:underline';

export function runName(run: ExplorationRun) {
  if (run.label) return run.label;
  const context = [run.save, run.mod, run.gameVersion].filter(Boolean).join(' · ');
  return context || (run.id === 'default' ? m.atlas_progress_default() : m.atlas_progress_run());
}

export function runLabel(run: ExplorationRun, runs: ExplorationRun[]) {
  const name = runName(run);
  const similar = runs.filter((other) => other.atlasId === run.atlasId && runName(other) === name);
  if (!similar.some((other) => other.id !== run.id)) return name;
  const detail = (item: ExplorationRun) =>
    item.label ? [item.save, item.mod, item.gameVersion].filter(Boolean).join(' · ') : '';
  const title = [name, detail(run)].filter(Boolean).join(' · ');
  const peers = similar.filter((other) => detail(other) === detail(run)).map((other) => other.id);
  return peers.some((id) => id !== run.id) ? title + ' · ' + shortenIdentifier(run.id, peers) : title;
}

export function fieldLabel(field: RunField) {
  return {
    label: m.atlas_progress_name(),
    gameVersion: m.atlas_progress_version(),
    mod: m.atlas_progress_mod(),
    save: m.atlas_progress_slot(),
    profile: m.atlas_progress_profile(),
  }[field];
}

export function summary(run: ExplorationRun) {
  return m.atlas_progress_counts({
    visited: run.targets.filter((mark) => mark.visited).length,
    notes: run.targets.filter((mark) => mark.note).length,
  });
}

export function Confirm({ label, description, accept }: { label: string; description: string; accept: () => void }) {
  const [pending, setPending] = useState<{ description: string; accept: () => void } | null>(null);
  return (
    <AlertDialog open={!!pending} onOpenChange={(open) => setPending(open ? { description, accept } : null)}>
      <AlertDialogTrigger render={<Button type="button" size="sm" variant="ghost" className={action} />}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle className="wrap-anywhere">{label}</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">{pending?.description ?? description}</AlertDialogDescription>
        <AlertDialogFooter className="flex-wrap">
          <AlertDialogCancel type="button" className={action}>
            {m.action_cancel()}
          </AlertDialogCancel>
          <AlertDialogAction
            type="button"
            className={action}
            variant="destructive"
            onClick={() => {
              setPending(null);
              pending?.accept();
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export type RunProps = { run: ExplorationRun; session: ProgressSession };

export function DeleteRun({ run, session: { store, book } }: RunProps) {
  return (
    <Confirm
      label={m.atlas_progress_delete()}
      description={m.atlas_progress_confirm_delete({ name: runLabel(run, book.local.runs) })}
      accept={() => store.deleteRun(book, run)}
    />
  );
}

function EditFields({ run, session, create, close }: RunProps & { create: boolean; close: () => void }) {
  const id = useId();
  const [initial] = useState(run);
  const [draft, setDraft] = useState<RunLabels>(() => (create ? emptyRun(run.atlasId) : run));
  const { book, store } = session;
  const changed = !create && fields.some((field) => initial[field] !== run[field]);
  function save() {
    const next = create ? emptyRun(run.atlasId, crypto.randomUUID()) : { ...run };
    for (const key of fields) next[key] = draft[key].trim();
    const updated = saveRun(book, next);
    if (store.edit(book, create ? selectRun(updated, next) : updated)) close();
  }
  return (
    <>
      <FormFields>
        {fields.map((field) => (
          <Field key={field} className={field === 'label' ? 'sm:col-span-2' : ''}>
            <FieldLabel htmlFor={id + field}>{fieldLabel(field)}</FieldLabel>
            <Input
              id={id + field}
              autoComplete="off"
              maxLength={100}
              required={create && field === 'label'}
              value={draft[field]}
              onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
            />
          </Field>
        ))}
      </FormFields>
      {changed ? <p role="alert">{m.atlas_progress_changed()}</p> : null}
      {session.phase === 'quota' ? <p role="alert">{m.atlas_progress_quota()}</p> : null}
      <FormActions>
        <Button
          type="button"
          className="ui-control"
          onClick={save}
          disabled={changed || (create && !draft.label.trim())}
        >
          {m.library_subject_save()}
        </Button>
        <Button type="button" className="ui-control" variant="ghost" onClick={close}>
          {m.action_cancel()}
        </Button>
      </FormActions>
    </>
  );
}

export function RunEditor({ run, session, create = false }: RunProps & { create?: boolean }) {
  const [open, setOpen] = useState(false);
  const label = create ? m.atlas_progress_new() : m.atlas_progress_edit();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" className={action} size="sm" variant="outline" />}>
        {label}
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pe-8 wrap-anywhere">{label}</DialogTitle>
        {open ? <EditFields run={run} session={session} create={create} close={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export function PrivateNote({
  run,
  target,
  session: { store, book, identity },
  edit,
}: RunProps & { target: string; edit?: NoteEdit }) {
  const id = useId();
  const note = run.targets.find((mark) => mark.target === target)?.note ?? '';
  const [local, setLocal] = useState<NoteDraft | null>(null);
  const draft = edit ? edit.draft : local;
  const setDraft = edit?.change ?? setLocal;
  const changed = draft && draft.before !== note;
  function save() {
    if (!draft || changed) return;
    if (edit) {
      const viewer = currentAtlasSession();
      if (!viewer.ready || viewer.identity !== identity) return;
    }
    if (store.edit(book, saveRun(book, markTarget(run, target, { note: draft.value.trim() })))) setDraft(null);
  }
  return (
    <Field className="min-w-0 gap-1">
      <FieldLabel htmlFor={id}>{m.atlas_progress_note()}</FieldLabel>
      <Textarea
        id={id}
        rows={2}
        maxLength={500}
        autoComplete="off"
        readOnly={edit?.full}
        value={draft?.value ?? note}
        onChange={(event) => setDraft({ before: draft?.before ?? note, value: event.target.value })}
      />
      {edit?.full ? <p role="status">{m.atlas_progress_note_limit()}</p> : null}
      {changed && (
        <div role="alert" className="text-sm wrap-anywhere">
          <p>{m.atlas_progress_changed()}</p>
          <p className="text-muted-foreground">{note ? m.favorites_current_note() : m.library_annotation_no_note()}</p>
          {note && <bdi className="block whitespace-pre-wrap">{note}</bdi>}
        </div>
      )}
      {draft ? (
        <div className="flex flex-wrap items-center gap-2">
          {edit && <span className="me-auto text-xs text-muted-foreground">{m.atlas_progress_unsaved()}</span>}
          <Button type="button" size="sm" className={action} onClick={save} disabled={!!changed}>
            {draft.value.trim() ? m.library_subject_save() : m.atlas_progress_remove_note()}
          </Button>
          <Button type="button" size="sm" variant="ghost" className={action} onClick={() => setDraft(null)}>
            {m.action_cancel()}
          </Button>
        </div>
      ) : null}
    </Field>
  );
}
