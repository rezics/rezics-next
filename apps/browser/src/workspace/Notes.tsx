import { ListRow } from '@rezics/ui/list-row';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowUpRight, Download, NotebookPen, Paperclip, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
  const [query, search] = useState('');
  const [sort, setSort] = useState<'updated' | 'title'>('updated');
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [dialog, show] = useState<
    'export' | 'import' | { note: ResearchNote; title: string; detail: string; reference?: boolean }
  >();
  const close = () => show(undefined);
  const reviewing = dialog === 'export' || dialog === 'import';
  useEffect(() => {
    if (!reviewing) return;
    onReview?.(space.id);
    return () => onReview?.();
  }, [reviewing, space.id, onReview]);
  const notes = space.notes ?? [];
  const needle = query.trim().toLowerCase();
  const links = useMemo(() => noteReferences(space), [space]);
  const words = referenceWords(needle);
  const results = notes
    .flatMap((note) => {
      const display = preview(note, needle, links, words);
      return display ? [{ note, ...display }] : [];
    })
    .sort((a, b) => {
      const order = sort === 'updated' ? a.note.updated - b.note.updated : titles.compare(a.title, b.title);
      return direction === 'asc' ? order : -order;
    });
  return (
    <section>
      <div className="section-head">
        <h2>Research notes</h2>
        <div className="actions grow justify-end max-sm:gap-1">
          <Button variant="ghost" className="ui-control max-sm:px-2" onClick={() => show('import')}>
            <Upload /> Import
          </Button>
          {notes.length > 0 && (
            <Button variant="ghost" className="ui-control max-sm:px-2" onClick={() => show('export')}>
              <Download /> Export
            </Button>
          )}
          <NewNote space={space} run={run} created={() => search('')} />
        </div>
      </div>
      {notes.length > 0 || query ? (
        <ListToolbar
          label="Research notes"
          filters={
            <Input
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
          {results.map(({ note, title, detail, reference }) => (
            <ListRow key={note.id}>
              <Button variant="ghost" className="row-main" onClick={() => run(() => openNote(space.id, note.id))}>
                <span className="tile max-sm:hidden">
                  <NotebookPen />
                </span>
                <span className="row-label">
                  <bdi className="local-name line-clamp-2">{title}</bdi>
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
                aria-label={'Delete ' + title + (note.name ? '' : ' · ' + detail)}
                onClick={() => show({ note, title, detail, reference })}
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
        <Dialog title="Delete note?" close={close} label="Delete" danger save={() => removeNote(space.id, dialog.note)}>
          <bdi className={dialog.reference ? 'wrap-anywhere' : 'line-clamp-3'}>{dialog.detail}</bdi>
          <p>
            Delete “<bdi>{dialog.title}</bdi>” from <bdi>{space.name}</bdi>? Saved links and files stay in place.
          </p>
        </Dialog>
      )}
    </section>
  );
}
