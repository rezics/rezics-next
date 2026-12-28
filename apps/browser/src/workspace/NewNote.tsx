import { FormActions } from '@rezics/ui/form-layout';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Plus } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useDraftWarning } from './common';
import { errorText, readLibrary, type Workspace } from './library';
import {
  hasNoteContent,
  noteDisplay,
  noteTitleLimit,
  openNote,
  saveNote,
  type NoteText,
  type ResearchNote,
} from './note-library';
import { useShelf } from './WorkspaceAccount';
import { openAccountNote, saveAccountNote } from './account-library';
import { TabAlreadyOpened } from './tabMembership';

type Draft = NoteText & { saving?: boolean; error?: string };
const DraftContext = createContext<{ draft?: Draft; change: (draft?: Draft) => void } | null>(null);

// Keep the text above the keyed workspace view. Only expose the current workspace's entry.
export function NewNoteDrafts({
  space,
  spaces,
  children,
}: {
  space: Workspace;
  spaces: Workspace[];
  children: ReactNode;
}) {
  const [drafts, setDrafts] = useState(() => new Map<string, Draft>());
  useDraftWarning(drafts.size > 0);

  useEffect(() => {
    setDrafts((previous) => {
      if (!previous.size) return previous;
      const ids = new Set(spaces.map((s) => s.id));
      const next = new Map(previous);
      for (const id of next.keys()) if (!id.startsWith('account:') && !ids.has(id)) next.delete(id);
      return next.size === previous.size ? previous : next;
    });
  }, [spaces]);

  // Account writing follows its owner across workspaces, including an unfinished draft.
  const { active } = useShelf();
  const id = active ? 'account:' + active.owner : space.id;
  function change(value?: Draft) {
    setDrafts((previous) => {
      // A late rejection cannot recreate a draft after the workspace was removed.
      if (value?.error && !previous.has(id)) return previous;
      const next = new Map(previous);
      if (value && (value.body || value.name)) next.set(id, value);
      else next.delete(id);
      return next;
    });
  }
  return <DraftContext.Provider value={{ draft: drafts.get(id), change }}>{children}</DraftContext.Provider>;
}

type Saved =
  | { id: string; state: 'opening' | 'unavailable'; message?: never }
  | { id: string; state: 'retry' | 'opened'; message: string };

function SavedNote({
  note,
  code,
  message,
  retry,
  close,
}: {
  note?: ResearchNote;
  code?: string;
  message?: string;
  retry?: () => void;
  close: () => void;
}) {
  const action = useRef<HTMLButtonElement>(null);
  const retryable = !!retry;
  useEffect(() => {
    action.current?.focus();
  }, [retryable, message]);

  return (
    <div className="workspace-form">
      {note && (
        <div className="flex flex-wrap items-baseline gap-x-2 font-medium wrap-anywhere">
          <bdi>{noteDisplay(note).title}</bdi>
          {code && (
            <code dir="ltr" className="text-xs">
              {code}
            </code>
          )}
        </div>
      )}
      <p role="status">{message}</p>
      <FormActions className="justify-end">
        <Button
          ref={retry ? undefined : action}
          variant={retry ? 'ghost' : 'default'}
          className="ui-control"
          onClick={close}
        >
          Done
        </Button>
        {retry && (
          <Button ref={action} className="ui-control" onClick={retry}>
            Open saved note
          </Button>
        )}
      </FormActions>
    </div>
  );
}

export function NewNote({ space, codes }: { space: Workspace; codes: ReadonlyMap<string, string> }) {
  const [saved, setSaved] = useState<Saved>();
  const { active } = useShelf();
  const target = saved && (active?.notes ?? space.notes)?.find((note) => note.id === saved.id);
  const unavailable = saved?.state === 'unavailable' || (saved?.state === 'retry' && !target);
  const { draft, change } = useContext(DraftContext)!;
  const [open, setOpen] = useState(false);
  const [discard, confirmDiscard] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const bodyId = useId();
  const title = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const editingTitle = useRef(false);
  const keep = useRef<HTMLButtonElement>(null);
  const failure = useRef<HTMLParagraphElement>(null);
  const pending = useRef<AbortController | null>(null);
  const name = draft?.name ?? '';
  const text = draft?.body ?? '';
  const busy = !!draft?.saving || saved?.state === 'opening';

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (discard) keep.current?.focus();
    else if (open) (editingTitle.current ? title : body).current?.focus();
  }, [open, discard]);
  useEffect(() => {
    if (draft?.error) failure.current?.focus();
  }, [draft?.error]);

  function clearDraft() {
    editingTitle.current = false;
    change();
    setOpen(false);
  }

  function close() {
    if (busy) return;
    if (discard) confirmDiscard(false);
    else setOpen(false);
  }

  async function openSaved(id: string) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaved({ id, state: 'opening' });
    try {
      const current = await readLibrary();
      if (controller.signal.aborted) return;
      const owner = current.spaces.find((s) => s.id === space.id);
      if (current.current !== space.id || (!active && !owner?.notes?.some((note) => note.id === id))) {
        setSaved({ id, state: 'unavailable' });
        return;
      }
      if (active) await openAccountNote(space.id, id);
      else await openNote(space.id, id);
      setSaved(undefined);
      setOpen(false);
    } catch (error) {
      if (error instanceof TabAlreadyOpened) {
        setSaved({ id, state: 'opened', message: error.message });
      } else {
        setSaved({
          id,
          state: 'retry',
          message: saved
            ? 'The tab still won’t open. You can return to Notes and try later.'
            : 'The tab didn’t open. Trying again won’t create another note.',
        });
      }
    } finally {
      pending.current = null;
    }
  }

  async function create() {
    if (!open || discard || saved || !draft || busy || pending.current || !hasNoteContent(draft)) return;
    const controller = new AbortController();
    pending.current = controller;
    const value = { name, body: text };
    change({ ...value, saving: true });
    let id: string;
    try {
      id = active
        ? await saveAccountNote(active.account, { ...value, references: [] })
        : await saveNote(space.id, { ...value, references: [] }, undefined, { create: controller.signal });
    } catch (error) {
      change({
        ...value,
        error: controller.signal.aborted ? 'Save interrupted. Try again.' : errorText(error),
      });
      return;
    } finally {
      pending.current = null;
    }
    // The write committed. Further attempts must only open this record.
    change();
    editingTitle.current = false;
    if (!controller.signal.aborted) void openSaved(id);
  }

  return (
    <>
      <Button ref={trigger} className="ui-control" disabled={busy} onClick={() => setOpen(true)}>
        {busy ? (
          'Saving…'
        ) : draft ? (
          'Resume draft'
        ) : (
          <>
            <Plus /> New note
          </>
        )}
      </Button>
      <ResponsiveDialog
        title={unavailable ? 'Note unavailable' : saved ? 'Note saved' : discard ? 'Discard draft?' : 'New note'}
        description={null}
        closeLabel="Close"
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        onOpenChangeComplete={(next) => {
          if (!next) {
            confirmDiscard(false);
            setSaved(undefined);
          } else if (!saved && !discard && !body.current?.form?.contains(document.activeElement))
            (editingTitle.current ? title : body).current?.focus();
        }}
        finalFocus={() => trigger.current ?? false}
      >
        {saved?.state === 'opening' ? (
          <p role="status">Opening tab…</p>
        ) : (
          saved && (
            <SavedNote
              note={unavailable ? undefined : target}
              code={codes.get(saved.id)}
              message={unavailable ? 'This note is no longer available here.' : saved.message}
              close={close}
              retry={!unavailable && saved.state === 'retry' ? () => void openSaved(saved.id) : undefined}
            />
          )
        )}
        {discard && (
          <div className="workspace-form">
            <p className="[overflow-wrap:anywhere]">
              Discard this unsaved note in <bdi>{active ? 'Account notes' : space.name}</bdi>? You cannot undo this.
            </p>
            <FormActions className="justify-end max-sm:pt-2">
              <Button ref={keep} variant="outline" className="ui-control" onClick={close}>
                Keep editing
              </Button>
              <Button variant="destructive" className="ui-control" onClick={clearDraft}>
                Discard draft
              </Button>
            </FormActions>
          </div>
        )}
        <form
          className={discard || saved ? 'hidden' : 'workspace-form gap-3 max-sm:gap-2'}
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void create();
            }
          }}
        >
          <div className="grid gap-1">
            <div className="actions min-h-8 justify-between max-md:min-h-11">
              <Label htmlFor={bodyId}>Note</Label>
              {draft && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ui-control-sm"
                  disabled={busy}
                  onClick={() => confirmDiscard(true)}
                >
                  Discard draft
                </Button>
              )}
            </div>
            <Textarea
              id={bodyId}
              ref={body}
              onFocus={() => {
                editingTitle.current = false;
              }}
              dir="auto"
              rows={4}
              readOnly={busy}
              value={text}
              onChange={(event) => change({ name, body: event.target.value })}
              className="min-h-24 max-h-[25dvh] overflow-auto font-normal"
              autoComplete="off"
              placeholder="Write your observations…"
            />
          </div>
          <Label className="grid gap-1">
            Title (optional)
            <Input
              ref={title}
              onFocus={() => {
                editingTitle.current = true;
              }}
              dir="auto"
              autoComplete="off"
              maxLength={noteTitleLimit}
              value={name}
              readOnly={busy}
              onChange={(event) => change({ name: event.target.value, body: text })}
            />
          </Label>
          <p className="text-xs [overflow-wrap:anywhere]">
            Closing or reloading this tab clears drafts.{' '}
            {active ? (
              <>
                Save to your REZICS account <bdi>{active.owner.slice(0, 8)}</bdi>
                {active.account.enabled ? ' to sync across browsers' : ' on this device while sync is off'}. Keep
                passwords, local paths and private links out.
              </>
            ) : (
              <>
                Anyone using this profile can read notes saved as plain text in <bdi>{space.name}</bdi>.
              </>
            )}
          </p>
          {draft?.error && (
            <p ref={failure} className="[overflow-wrap:anywhere]" role="alert" tabIndex={-1}>
              {draft.error}
            </p>
          )}
          <FormActions className="justify-end max-sm:pt-2">
            <Button type="button" variant="ghost" className="ui-control" disabled={busy} onClick={close}>
              {draft ? 'Keep draft' : 'Cancel'}
            </Button>
            <Button
              className="ui-control"
              type="submit"
              aria-keyshortcuts="Control+S Meta+S"
              disabled={busy || !draft || !hasNoteContent(draft)}
            >
              {busy ? 'Saving…' : 'Create and open'}
            </Button>
          </FormActions>
        </form>
      </ResponsiveDialog>
    </>
  );
}
