import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ArrowUpRight, NotebookPen, Paperclip, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Dialog, field } from './common';
import type { Item, Run, Workspace } from './library';
import { describeLink, removeNote, saveNote, type ResearchNote } from './note-library';

export async function openNote(id: string) {
  return chrome.tabs.create({ url: chrome.runtime.getURL('index.html#note=' + id) });
}

function preview(note: ResearchNote, needle: string, links: Map<string, Item>) {
  if (!needle || note.name.toLowerCase().includes(needle)) return note.body.trimStart().slice(0, 180) || 'No text yet';
  const index = note.body.toLowerCase().indexOf(needle);
  if (index !== -1) return (index > 20 ? '…' : '') + note.body.slice(Math.max(index - 20, 0), index + 160);
  for (const id of note.references) {
    const item = links.get(id);
    if (!item) continue;
    const match = item.name + ' · ' + describeLink(item);
    if (match.toLowerCase().includes(needle)) return match;
  }
}

export function Notes({ space, run }: { space: Workspace; run: Run }) {
  const [query, search] = useState('');
  const [dialog, show] = useState<ResearchNote | 'new'>();
  const close = () => show(undefined);
  const notes = space.notes ?? [];
  const needle = query.trim().toLowerCase();
  const links = new Map(space.items.map((item) => [item.id, item]));
  const results = notes
    .flatMap((note) => {
      const text = preview(note, needle, links);
      return text ? [{ note, text }] : [];
    })
    .sort((a, b) => b.note.updated - a.note.updated);
  return (
    <section>
      <div className="section-head">
        <h2>Research notes</h2>
        <Button className="ui-control" onClick={() => show('new')}>
          <Plus /> New note
        </Button>
      </div>
      {notes.length > 0 || query ? (
        <Input
          type="search"
          autoComplete="off"
          aria-label="Search notes and references"
          placeholder="Search notes and references"
          value={query}
          onChange={(event) => search(event.target.value)}
        />
      ) : (
        <p className="empty">Write a note and collect saved sites, files and servers in this workspace.</p>
      )}
      {results.length > 0 ? (
        <ul className="rows mt-2">
          {results.map(({ note, text }) => (
            <ListRow key={note.id}>
              <Button variant="ghost" className="row-main" onClick={() => run(() => openNote(note.id))}>
                <span className="tile max-sm:hidden">
                  <NotebookPen />
                </span>
                <span className="row-label">
                  <bdi className="local-name line-clamp-2">{note.name}</bdi>
                  <small dir="auto">{text}</small>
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
                aria-label={'Delete ' + note.name}
                onClick={() => show(note)}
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
          REZICS Knowledge <ArrowUpRight className="size-4" />
        </a>
      </footer>
      {dialog === 'new' && (
        <Dialog
          title="New note"
          label="Create and open"
          close={close}
          save={async (data) => {
            const id = await saveNote(space.id, { name: field(data, 'title'), body: '', references: [] });
            search('');
            run(() => openNote(id));
          }}
        >
          <Label className="grid gap-2">
            Title
            <Input name="title" autoComplete="off" maxLength={160} required />
          </Label>
          <p>
            Saved as plain text in <bdi>{space.name}</bdi> on this device. Anyone using this profile can read it.
          </p>
        </Dialog>
      )}
      {dialog && dialog !== 'new' && (
        <Dialog title="Delete note?" close={close} label="Delete" danger save={() => removeNote(space.id, dialog)}>
          {dialog.body.trim() && <bdi className="line-clamp-3">{dialog.body.slice(0, 180)}</bdi>}
          <p>
            Delete “<bdi>{dialog.name}</bdi>” from <bdi>{space.name}</bdi>? Saved links and files stay in place.
          </p>
        </Dialog>
      )}
    </section>
  );
}
