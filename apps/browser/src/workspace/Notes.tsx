import { identityPeers, shortenIdentifier } from '@rezics/ui/identifier-text';
import { ListRow } from '@rezics/ui/list-row';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight, Download, NotebookPen, Paperclip, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog } from './common';
import { NewNote } from './NewNote';
import type { Run, Workspace } from './library';
import { matchesReference, noteReferences, referenceText, referenceWords, type Reference } from './note-references';
import { NoteFiles } from './NoteFiles';
import { noteDisplay, noteMatch, openNote, removeNote, type ResearchNote } from './note-library';

const titles = new Intl.Collator(undefined, { numeric: true });

function preview(note: ResearchNote, needle: string, links: Map<string, Reference>, words: string[]) {
  const { title, detail } = noteDisplay(note, 180);
  if (!needle || title.toLowerCase().includes(needle)) return { title, detail };
  const match = noteMatch(note, needle);
  if (match) return { title, detail: match };
  for (const id of note.references) {
    const link = links.get(id);
    if (link && words.length && matchesReference(link, words))
      return { title, detail: referenceText(link), reference: true };
  }
}

export function Notes({ space, run, onReview }: { space: Workspace; run: Run; onReview?: (id?: string) => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const filter = useRef<HTMLInputElement>(null);
  const [query, search] = useState('');
  const [sort, setSort] = useState<'updated' | 'title'>('updated');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [dialog, show] = useState<
    'export' | 'import' | { note: ResearchNote; title: string; detail: string; reference?: boolean; code?: string }
  >();
  const reviewing = dialog === 'export' || dialog === 'import';
  useEffect(() => {
    if (!reviewing) return;
    onReview?.(space.id);
    return () => onReview?.();
  }, [reviewing, space.id, onReview]);
  const notes = space.notes ?? [];
  const changed =
    typeof dialog === 'object' &&
    !notes.some((note) => note.id === dialog.note.id && note.updated === dialog.note.updated);
  const warning = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (changed) warning.current?.focus();
  }, [changed]);

  // Keep the same tie-breaker after filtering, including on a receipt outside the results.
  const codes = useMemo(() => {
    const groups = identityPeers(
      space.notes ?? [],
      (note) => note.id,
      (note) => [noteDisplay(note).title],
    );
    return new Map([...groups].map(([id, peers]) => [id, shortenIdentifier(id, peers)]));
  }, [space.notes]);
  const needle = query.trim().toLowerCase();
  const links = useMemo(() => noteReferences(space), [space]);
  const words = referenceWords(needle);
  const results = notes
    .flatMap((note) => {
      const display = preview(note, needle, links, words);
      return display ? [{ note, code: codes.get(note.id), ...display }] : [];
    })
    .sort((a, b) => {
      const order = sort === 'updated' ? a.note.updated - b.note.updated : titles.compare(a.title, b.title);
      return direction === 'asc' ? order : -order;
    });
  function close() {
    show(undefined);
    if (typeof dialog === 'object' && !results.some(({ note }) => note.id === dialog.note.id)) {
      (filter.current ?? heading.current)?.focus();
    }
  }

  return (
    <section>
      <div className="section-head">
        <h2 ref={heading} tabIndex={-1}>
          Research notes
        </h2>
        <div className="actions grow justify-end max-sm:gap-1">
          <Button variant="ghost" className="ui-control max-sm:px-2" onClick={() => show('import')}>
            <Upload /> Import
          </Button>
          {notes.length > 0 && (
            <Button variant="ghost" className="ui-control max-sm:px-2" onClick={() => show('export')}>
              <Download /> Export
            </Button>
          )}
          <NewNote space={space} codes={codes} />
        </div>
      </div>
      {notes.length > 0 || query ? (
        <ListToolbar
          label="Research notes"
          filters={
            <Input
              ref={filter}
              className="min-w-0 flex-[1_1_11rem]"
              type="search"
              autoComplete="off"
              aria-label="Search notes and references"
              placeholder="Find by text or link"
              value={query}
              onChange={(event) => search(event.target.value)}
            />
          }
          sort={
            results.length > 1 && (
              <SortMenu<'updated' | 'title'>
                label="Sort notes"
                value={sort}
                options={[
                  { value: 'updated', label: 'Edited' },
                  { value: 'title', label: 'Title' },
                ]}
                onValueChange={(field) => {
                  setSort(field);
                  setDirection(field === 'updated' ? 'desc' : 'asc');
                }}
                direction={{
                  label: 'Direction',
                  value: direction,
                  ascending: sort === 'updated' ? 'Oldest first' : 'A to Z',
                  descending: sort === 'updated' ? 'Newest first' : 'Z to A',
                  onValueChange: setDirection,
                }}
              />
            )
          }
        />
      ) : (
        <p className="empty">Write a note and collect saved sites, files and servers in this workspace.</p>
      )}
      {results.length > 0 ? (
        <ul className="rows mt-2">
          {results.map(({ note, title, detail, reference, code }) => (
            <ListRow key={note.id}>
              <Button variant="ghost" className="row-main" onClick={() => run(() => openNote(space.id, note.id))}>
                <span className="tile max-sm:hidden">
                  <NotebookPen />
                </span>
                <span className="row-label">
                  <bdi className="local-name line-clamp-2">{title}</bdi>
                  {code && (
                    <code dir="ltr" className="text-xs text-muted-foreground">
                      {code}
                    </code>
                  )}
                  <small className={reference ? 'destination' : undefined} dir="auto">
                    {detail}
                  </small>
                </span>
                {note.references.length > 0 && (
                  <small className="ms-auto inline-flex shrink-0 items-center gap-1">
                    <Paperclip />
                    {note.references.length}
                    <span className="sr-only">{note.references.length === 1 ? ' reference' : ' references'}</span>
                  </small>
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="ui-touch-target"
                aria-label={'Delete ' + title + (code ? ' · ' + code : '') + (note.name ? '' : ' · ' + detail)}
                onClick={() => show({ note, title, detail, reference, code })}
              >
                <Trash2 />
              </Button>
            </ListRow>
          ))}
        </ul>
      ) : (
        needle && (
          <p className="empty" role="status">
            No notes match this search.
          </p>
        )
      )}
      <footer className="actions mt-4 justify-between border-t pt-2">
        <small>Saved in this browser profile only</small>
        <a
          href="https://rezics.com/en/knowledge"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1 font-medium"
        >
          Web Notes <ArrowUpRight className="size-4" />
        </a>
      </footer>
      {reviewing && (
        <NoteFiles space={space} importing={dialog === 'import'} close={close} onImport={() => search('')} />
      )}
      {typeof dialog === 'object' && (
        <Dialog
          title="Delete note?"
          close={close}
          label="Delete"
          danger
          disabled={changed}
          save={() => removeNote(space.id, dialog.note)}
        >
          {changed ? (
            <p ref={warning} role="alert" tabIndex={-1}>
              This note changed or was removed. Close this message and check the list again.
            </p>
          ) : (
            <>
              <p>
                Delete “<bdi>{dialog.title}</bdi>”
                {dialog.code && (
                  <>
                    {' '}
                    <code dir="ltr">{dialog.code}</code>
                  </>
                )}{' '}
                from <bdi>{space.name}</bdi>? Saved links and files stay in place.
              </p>
              {dialog.reference && <bdi className="wrap-anywhere">{dialog.detail}</bdi>}
              {dialog.code && dialog.note.body ? (
                <div
                  className="max-h-[30dvh] overflow-y-auto whitespace-pre-wrap wrap-anywhere"
                  tabIndex={0}
                  dir="auto"
                >
                  {dialog.note.body}
                </div>
              ) : (
                !dialog.reference && <bdi className="line-clamp-3">{dialog.detail}</bdi>
              )}
            </>
          )}
        </Dialog>
      )}
    </section>
  );
}
