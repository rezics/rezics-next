import { useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { chicagoNote, type CheckedBibliography, type EditionWording, type NoteOptions } from './chicago';
import { PassageChoice, SourceLink } from './pandoc-citation';
import { CitationPreview } from './preview';

export function BookNote({
  checked,
  locale,
  initial,
  edit,
}: {
  checked: CheckedBibliography;
  locale: Locale;
  initial: number;
  edit: (index: number, focus: 'authors' | 'location') => void;
}) {
  const o = { locale };
  const [position, setPosition] = useState(String(initial));
  const index = Number(position);
  const source = checked.inline.markers[index]!.source;
  const [options, setOptions] = useState<NoteOptions>({});
  // Keep a correction when the writer checks the other form of this exact passage.
  const [otherForm, setOtherForm] = useState<NoteOptions>({});
  const [reviewed, setReviewed] = useState(() => new Map<string, EditionWording>());
  const note = chicagoNote(checked, index, options, reviewed);
  const error = useId();
  const requirement = useId();
  const fields = useRef<HTMLDivElement>(null);
  const edition = reviewed.get(source.id);
  const form = 'short' in note && note.short ? 'short' : 'full';
  const saved = 'first' in note ? edition?.[form] : undefined;
  const repeated = checked.sources.some((entry) => entry.source.id === source.id && entry.positions.length > 1);
  const applied =
    !note.issue &&
    saved &&
    saved.title === note.title &&
    saved.shortAuthor === (note.needsShortAuthor ? note.who : undefined);

  function switchForm() {
    if (!('short' in note)) return;
    setOtherForm(options);
    setOptions({ ...otherForm, full: note.short, priorFullNote: !note.short && !note.repeated });
  }

  function remember() {
    if (note.issue) return;
    const wording = { title: note.title, ...(note.needsShortAuthor && { shortAuthor: note.who }) };
    setReviewed(new Map(reviewed).set(source.id, { ...edition, [form]: wording }));
    setOptions({ full: form === 'full', priorFullNote: options.priorFullNote === true });
  }
  function clear() {
    const next = { ...edition };
    delete next[form];
    setReviewed(new Map(reviewed).set(source.id, next));
    setOptions({ full: form === 'full', priorFullNote: options.priorFullNote === true });
    fields.current?.querySelector<HTMLInputElement>('label input')?.focus();
  }
  const reuse = repeated && 'first' in note && (
    <>
      {!note.issue && (
        <Button type="button" className="ui-control" variant="outline" onClick={applied ? clear : remember}>
          {applied ? m.cite_note_clear({}, o) : saved ? m.cite_note_update({}, o) : m.cite_note_reuse({}, o)}
        </Button>
      )}
      {saved && !applied && (
        <Button type="button" className="ui-control" variant="outline" onClick={clear}>
          {m.cite_note_clear({}, o)}
        </Button>
      )}
    </>
  );
  const failures = {
    edition: m.cite_note_edition({}, o),
    author: m.cite_note_author({}, o),
    roles: m.cite_note_roles({}, o),
    publication: m.cite_note_publication({}, o),
    name: m.cite_note_name({}, o),
    collision: m.cite_note_collision({}, o),
    pages: m.cite_note_pages({}, o),
    size: m.subject_citation_unavailable({}, o),
    incomplete: m.cite_note_incomplete({}, o),
  };
  return (
    <div ref={fields} className="grid min-w-0 gap-3">
      <PassageChoice
        checked={checked}
        locale={locale}
        label={m.cite_note_label({}, o)}
        position={position}
        setPosition={(value) => {
          if (position !== value) {
            setOptions({});
            setOtherForm({});
            setPosition(value);
          }
        }}
      />
      {'first' in note && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h2 className="font-semibold">
              {note.short
                ? note.repeated
                  ? m.cite_note_short({ position: note.first }, o)
                  : m.cite_note_later({}, o)
                : m.cite_note_full({}, o)}
            </h2>
            {!note.ambiguous && (
              <Button
                type="button"
                variant="link"
                className="ui-control-sm"
                aria-describedby={note.repeated ? undefined : requirement}
                onClick={switchForm}
              >
                {note.short ? m.cite_note_use_full({}, o) : m.cite_note_use_short({}, o)}
              </Button>
            )}
          </div>
          {!note.repeated && !note.ambiguous && (
            <p id={requirement} className="text-muted-foreground">
              {m.cite_note_prior({}, o)}
            </p>
          )}
          {note.ambiguous && <p role="status">{m.cite_note_ambiguous({}, o)}</p>}
          {note.needsShortAuthor && (
            <label className="grid gap-1 font-medium">
              <span>
                {m.cite_note_surname({}, o)} · <bdi>{note.author}</bdi>
              </span>
              <Input
                dir="auto"
                autoComplete="off"
                aria-invalid={note.issue === 'name'}
                aria-describedby={note.issue === 'name' ? error : undefined}
                value={options.shortAuthor ?? note.who}
                maxLength={1024}
                onChange={(event) => setOptions({ ...options, shortAuthor: event.target.value })}
              />
            </label>
          )}
          <label className="grid min-w-0 gap-1 font-medium">
            {note.short ? m.cite_note_title_short({}, o) : m.cite_note_title({}, o)}
            <Input
              dir="auto"
              autoComplete="off"
              aria-invalid={note.issue === 'collision'}
              aria-describedby={note.issue === 'collision' ? error : undefined}
              value={options.title ?? note.title}
              maxLength={8192}
              onChange={(event) => setOptions({ ...options, title: event.target.value })}
            />
          </label>
        </>
      )}
      {note.issue ? (
        <>
          <p role="status" id={error}>
            {failures[note.issue]}
          </p>
          {saved && <div className="flex flex-wrap">{reuse}</div>}
        </>
      ) : (
        <CitationPreview
          key={position + form}
          group="inline"
          locale={locale}
          shortened={false}
          text={note.text}
          note={note.parts}
          actions={reuse}
        />
      )}
      {saved && (
        <p role="status" className="text-muted-foreground">
          {applied
            ? form === 'short'
              ? m.cite_note_applied_short({}, o)
              : m.cite_note_applied_full({}, o)
            : m.cite_note_draft({}, o)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3">
        <Button
          type="button"
          className="ui-control-sm"
          variant="outline"
          onClick={() => edit(index, note.issue === 'author' ? 'authors' : 'location')}
        >
          {note.issue === 'author' ? m.cite_author_add({}, o) : m.library_collection_edit({}, o)}
        </Button>
        <SourceLink href={source.sourcesHref} locale={locale} />
        <span className="text-muted-foreground">{m.changes_revision({ revision: String(source.revision) }, o)}</span>
      </div>
      <p className="text-muted-foreground">{m.cite_note_hint({}, o)}</p>
    </div>
  );
}
