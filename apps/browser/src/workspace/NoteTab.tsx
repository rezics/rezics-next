import { ListRow } from '@rezics/ui/list-row';
import { ActionBar } from '@rezics/ui/toolbar';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { Button } from '@rezics/ui/shadcn/button';
import { Kbd } from '@rezics/ui/shadcn/kbd';
import { Label } from '@rezics/ui/shadcn/label';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowUpRight, Paperclip, Search, Unlink, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, useDraftWarning } from './common';
import { NoteReview } from './NoteReview';
import { readNoteReview, type Review } from './note-review';
import { SavedTabs } from './SavedTabs';
import { errorText, useLibrary } from './library';
import { AddReferences, ReferenceLabel } from './NoteReferences';
import { checkReferences, noteReferences, referenceText, sameReference, type Reference } from './note-references';
import {
  hasNoteContent,
  noteDisplay,
  noteTitleLimit,
  openReference,
  saveNote,
  type ResearchNote,
} from './note-library';

type Draft = { spaceId: string; original: ResearchNote; value: ResearchNote };

export function NoteTab({ id }: { id: string }) {
  const { library, error } = useLibrary();
  const body = useRef<HTMLTextAreaElement>(null);
  const [noteId, setNoteId] = useState(id);
  const [draft, edit] = useState<Draft>();
  const [review, setReview] = useState<Review>();
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const returningFromReview = useRef(false);
  const [operation, setOperation] = useState<'saving' | 'reading'>();
  const pending = !!operation;
  const [failure, report] = useState('');
  const [openFailure, setOpenFailure] = useState<{ id: string; message: string }>();
  const [dialog, show] = useState<'add' | 'discard' | 'find' | Reference>();
  const heading = useRef<HTMLHeadingElement>(null);
  const openError = useRef<HTMLParagraphElement>(null);
  const space = library?.spaces.find((s) =>
    draft ? s.id === draft.spaceId : s.notes?.some((note) => note.id === noteId),
  );
  const active = library?.spaces.find((s) => s.id === library.current);
  const canFind = space && space.id === active?.id && !!space.layouts?.length && !pending;
  const current = space?.notes?.find((note) => note.id === noteId);
  const note = draft?.value ?? current;
  const stale = draft && current?.updated !== draft.original.updated;
  const dirty = !!draft;
  const empty = note && !hasNoteContent(note);
  const canSave = !!draft && !!space && !pending && !empty;
  const links = useMemo(() => noteReferences(space, note?.references), [space, note?.references]);
  const available = useMemo(() => {
    const attached = new Set(note?.references);
    return [...links.values()].filter((link) => link.item && !attached.has(link.id));
  }, [links, note?.references]);

  const changedReference =
    typeof dialog === 'object' &&
    (!note?.references.includes(dialog.id) || !sameReference(dialog, links.get(dialog.id)));

  useEffect(() => {
    if (openFailure) openError.current?.scrollIntoView({ block: 'nearest' });
  }, [openFailure]);

  useEffect(() => {
    if (dialog === 'find' && (!space || active?.id !== space.id)) show(undefined);
  }, [dialog, space, active]);

  useEffect(() => {
    document.title = (current ? noteDisplay(current).title : 'Research note') + ' · REZICS Browser';
  }, [current]);

  useDraftWarning(dirty);

  useEffect(() => {
    if (!review && returningFromReview.current) (reviewTrigger.current ?? body.current)?.focus();
    returningFromReview.current = !!review;
  }, [review]);

  const saveFailure = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (failure) saveFailure.current?.focus();
  }, [failure]);

  function change(patch: Partial<Pick<ResearchNote, 'name' | 'body' | 'references'>>) {
    if (!space || !note || pending) return;
    const original = draft?.original ?? note;
    const value = { ...note, ...patch };
    report('');
    const same =
      value.name === original.name &&
      value.body === original.body &&
      value.references.length === original.references.length &&
      value.references.every((id, index) => id === original.references[index]);
    edit(same && !stale ? undefined : { spaceId: space.id, original, value });
  }

  async function beginReview() {
    if (!draft || !space || !current || pending) return;
    setOperation('reading');
    report('');
    try {
      setReview(await readNoteReview(space, draft.value));
    } catch (e) {
      report(errorText(e));
    } finally {
      setOperation(undefined);
    }
  }

  async function save() {
    if (!canSave) return;
    setOperation('saving');
    report('');
    try {
      const saved = await saveNote(space.id, draft.value, stale ? undefined : draft.original);
      if (saved !== noteId) {
        if (location.hash === '#note=' + noteId) history.replaceState(history.state, '', '#note=' + saved);
        setNoteId(saved);
      }
      edit(undefined);
    } catch (e) {
      report(errorText(e));
    } finally {
      setOperation(undefined);
    }
  }

  if (review && draft) {
    return (
      <NoteReview
        original={draft.original}
        draft={draft.value}
        review={review}
        space={space}
        current={current}
        close={(saved) => {
          setReview(undefined);
          if (saved) edit(undefined);
        }}
      />
    );
  }

  return (
    <main
      className="work"
      onKeyDown={(event) => {
        if (dialog || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
        if (canFind && event.shiftKey && event.key.toLowerCase() === 'f') {
          event.preventDefault();
          show('find');
          return;
        }
        if (event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        if (stale) void beginReview();
        else void save();
      }}
    >
      <header className="mb-3 border-b pb-3">
        <ActionBar
          label="Research note"
          context={
            <a
              className="inline-flex min-h-11 min-w-0 items-center gap-2 font-semibold"
              href="./index.html?section=knowledge"
              onClick={(event) => {
                if (!dirty || event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                report('Save or discard your draft before returning to Notes.');
              }}
            >
              <RezicsMark product="browser" />
              <span className="min-w-0">
                Notes
                <small className="block truncate">
                  <bdi>{active?.name}</bdi>
                </small>
              </span>
            </a>
          }
        >
          {note && (
            <div className="actions ms-auto justify-end">
              <small role="status">
                {operation === 'reading'
                  ? 'Reading…'
                  : pending
                    ? 'Saving…'
                    : dirty
                      ? 'Unsaved'
                      : 'Saved on this device'}
              </small>
              {draft && (
                <Button variant="ghost" className="ui-control" disabled={pending} onClick={() => show('discard')}>
                  Discard
                </Button>
              )}
              <Button
                variant={stale && current ? 'outline' : 'default'}
                className="ui-control"
                disabled={!canSave}
                onClick={save}
              >
                {stale && space ? 'Save a copy' : 'Save'}
              </Button>
            </div>
          )}
        </ActionBar>
      </header>
      {space && active && active.id !== space.id && (
        <p role="status" className="mb-4">
          This note stays in <bdi>{space.name}</bdi> while <bdi>{active.name}</bdi> is selected.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {failure && (
        <p ref={saveFailure} role="alert" tabIndex={-1}>
          {failure}
        </p>
      )}
      {library && !note && <p role="alert">This note was removed or is unavailable in this profile.</p>}
      {stale && (
        <div className="actions mb-4 justify-between rounded-lg bg-muted p-3">
          <span role="status">
            {!space
              ? 'This workspace was removed. Copy your draft before leaving this tab.'
              : current
                ? 'Another tab saved changes. Review both versions to update this note.'
                : 'This note was deleted. Save a copy to keep your draft.'}
          </span>
          {current && (
            <Button
              className="ui-control"
              ref={reviewTrigger}
              disabled={pending}
              onClick={beginReview}
              aria-keyshortcuts="Control+S Meta+S"
              title="Review changes (Ctrl or Command + S)"
            >
              Review changes
            </Button>
          )}
        </div>
      )}
      {note && (
        <div className="grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-9">
          <section className="grid min-w-0 content-start gap-4" aria-label="Edit note">
            <Label className="grid min-w-0 gap-2">
              Title (optional)
              <Textarea
                dir="auto"
                rows={1}
                value={note.name}
                className="min-h-11 py-2.5 leading-snug font-semibold md:text-lg"
                autoComplete="off"
                maxLength={noteTitleLimit}
                readOnly={!space || pending}
                onChange={(event) => change({ name: event.target.value.replaceAll('\n', ' ') })}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  body.current?.focus();
                }}
              />
            </Label>
            {empty && <p role="alert">Write a note or enter a title.</p>}
            <Label className="grid min-w-0 gap-2">
              Note
              <Textarea
                ref={body}
                dir="auto"
                className="max-h-[55dvh] min-h-[28dvh] leading-relaxed font-normal lg:min-h-[50dvh] md:text-base"
                placeholder="Write your observations…"
                value={note.body}
                readOnly={!space || pending}
                onChange={(event) => change({ body: event.target.value })}
              />
            </Label>
            {canFind && (
              <Button
                className="ui-control justify-self-start"
                variant="outline"
                aria-keyshortcuts="Control+Shift+F Meta+Shift+F"
                title="Find saved tabs (Ctrl or Command + Shift + F)"
                onClick={() => show('find')}
              >
                <Search /> Find saved tabs
                <Kbd aria-hidden="true" className="max-md:hidden">
                  Ctrl Shift F
                </Kbd>
              </Button>
            )}
          </section>
          <section className="min-w-0" aria-label="References">
            <div className="section-head">
              <h2 tabIndex={-1} ref={heading}>
                References
              </h2>
              {available.length > 0 && (
                <Button variant="outline" className="ui-control" disabled={pending} onClick={() => show('add')}>
                  <Paperclip /> Add links
                </Button>
              )}
            </div>
            {!note.references.length && (
              <p>
                {available.length
                  ? 'Collect saved links from this workspace.'
                  : 'Save a site, file or server in this workspace to link it here.'}
              </p>
            )}
            <ul className="rows">
              {note.references.map((linkId) => {
                const link = links.get(linkId)!;
                return (
                  <ListRow key={linkId} className="flex-wrap">
                    {space && link.item ? (
                      <Button
                        variant="ghost"
                        className="row-main"
                        aria-label={'Open ' + referenceText(link)}
                        onClick={async () => {
                          setOpenFailure(undefined);
                          try {
                            await openReference(space.id, link);
                          } catch (e) {
                            setOpenFailure({ id: linkId, message: errorText(e) });
                          }
                        }}
                      >
                        <ReferenceLabel link={link} />
                        <ArrowUpRight className="ms-auto" />
                      </Button>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-center gap-2 px-2 text-muted-foreground">
                        <Unlink className="size-4 shrink-0" /> <ReferenceLabel link={link} />
                      </span>
                    )}
                    {space && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="ui-touch-target"
                        disabled={pending}
                        aria-label={'Detach ' + referenceText(link)}
                        onClick={() => show(link)}
                      >
                        <X />
                      </Button>
                    )}
                    {openFailure?.id === linkId && (
                      <p role="alert" className="basis-full px-2 pb-2" ref={openError}>
                        {openFailure.message}
                      </p>
                    )}
                  </ListRow>
                );
              })}
            </ul>
          </section>
          {dialog === 'find' && space && active?.id === space.id && (
            <SavedTabs space={space} close={() => show(undefined)} />
          )}
          {dialog === 'add' && space && (
            <AddReferences
              spaceId={space.id}
              links={links}
              available={available}
              close={() => {
                show(undefined);
                if (!available.length) heading.current?.focus();
              }}
              add={(ids) => change({ references: [...new Set([...note.references, ...ids])] })}
            />
          )}
          {typeof dialog === 'object' && space && (
            <Dialog
              title="Detach reference?"
              label="Detach"
              close={() => {
                show(undefined);
                if (!note.references.includes(dialog.id)) heading.current?.focus();
              }}
              disabled={changedReference}
              save={async () => {
                await checkReferences(space.id, [dialog]);
                setOpenFailure(undefined);
                change({ references: note.references.filter((id) => id !== dialog.id) });
              }}
            >
              <ReferenceLabel link={dialog} />
              {changedReference ? (
                <p role="alert">This reference changed. Close and check the note again.</p>
              ) : (
                <p>Remove this reference from the draft? Saved links stay in the workspace.</p>
              )}
            </Dialog>
          )}
        </div>
      )}
      {dialog === 'discard' && (
        <Dialog
          title="Discard unsaved changes?"
          close={() => show(undefined)}
          label="Discard"
          danger
          save={async () => {
            edit(undefined);
            report('');
          }}
        >
          <p>This draft will be lost. Saved notes and links stay in place.</p>
        </Dialog>
      )}
    </main>
  );
}
