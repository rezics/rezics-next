import { useLayoutEffect, useRef, useState } from 'react';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { ChoiceField } from '@rezics/ui/choice-field';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { referenceCopy } from '../reference-copy';
import { knowledgeControl } from '../workspace';
import type { TableCopy } from './copy';
import { available } from './csv';
import { csvCopy } from './csv-copy';
import { matchCopy } from './csv-match-copy';
import { RecordFields, useTableDeparture } from './editor';
import { intakeCopy } from './intake-copy';
import { propertyLabel } from './labels';
import type { NoteAccess } from './note-access';
import { NotePicker } from './note-picker';
import { liveNote, NoteIdentity } from './note-review';
import { projectCopy } from './project-copy';
import { lengths, writeTable, type PropertyKey, type ResearchTable, type RowReference, type Study } from './records';

type Field = '' | 'source' | PropertyKey;
type Picked = {
  notebook: string;
  suffix: string;
  title: string;
  excerpt: string;
  note: RowReference & { target: { kind: 'revision' } };
  duplicate?: number;
  confirmed?: boolean;
  draft?: { row: Study; year: string };
};

function preview(text: string, limit: number) {
  return text.length <= limit ? text : text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
}

function propose(item: Picked, field: Field, excerpt: boolean): Study {
  const { note, notebook, title } = item;
  return {
    id: 0,
    title: preview(title, lengths.title),
    reference: note,
    source: field === 'source' ? preview(notebook, lengths.source) : '',
    finding: excerpt ? item.excerpt : '',
    status: 'queue',
    year: null,
    ...(field && field !== 'source' ? { answers: { [field]: preview(notebook, lengths.answer) } } : {}),
  };
}

type Props = {
  table: ResearchTable;
  copy: TableCopy;
  access: NoteAccess;
  browse: NonNullable<NoteAccess['browse']>;
  destination: 'account' | 'device' | 'temporary';
  addNotes: (table: ResearchTable, message: string) => void;
  cancel: () => void;
};

export function NoteIntake({ table, copy, access, browse, destination, addNotes, cancel }: Props) {
  const locale = getLocale();
  const words = intakeCopy[locale];
  const csv = csvCopy[locale];
  const ref = referenceCopy(locale);
  const [picks, setPicks] = useState<Picked[]>([]);
  const [field, setField] = useState<Field>('source');
  const [excerpt, setExcerpt] = useState(false);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const limit = Math.min(10, available(table));
  const properties = table.properties ?? [];
  const ready = picks.length > 0 && picks.length <= limit && picks.every((p) => !p.duplicate || p.confirmed);
  useTableDeparture(!!picks.length, copy);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [review, error]);
  const current = () => active.current && access.current();
  function change(index: number, patch?: Partial<Picked>) {
    setError('');
    setPicks(picks.flatMap((p, i) => (i !== index ? [p] : patch ? [{ ...p, ...patch }] : [])));
    if (!patch && picks.length === 1) setReview(false);
  }

  async function choose(note: RowReference, suffix: string, notebook: string) {
    if (!current() || busy) return;
    const same = (other?: RowReference) =>
      other?.notebookId === note.notebookId && other.target.documentId === note.target.documentId;
    if (picks.some((p) => same(p.note))) return setError(words.picked);
    if (picks.length >= limit) return setError(csv.room + ' · 0');
    setBusy(true);
    setError('');
    const result = await access.inspect(note);
    if (!current()) return;
    setBusy(false);
    if (result.state !== 'ready') return setError(m.knowledge_private_unavailable());
    const { documentId, revisionId, sha256, title } = result;
    const first =
      documentTextOutsideSpoilers(result.body)
        .find((text) => text.trim())
        ?.trim() ?? '';
    const duplicate = table.rows.find((row) => same(row.reference));
    setPicks([
      ...picks,
      {
        note: { notebookId: note.notebookId, target: { kind: 'revision', documentId, revisionId, sha256 } },
        notebook,
        suffix,
        title,
        excerpt: preview(first.replace(/\r\n?/g, '\n'), 280),
        ...(duplicate ? { duplicate: duplicate.id } : {}),
      },
    ]);
  }

  const drafts = picks.map((p) => p.draft ?? { row: propose(p, field, excerpt), year: '' });
  async function apply() {
    if (!review || !ready || busy || !current() || !form.current?.reportValidity()) return;
    const rows = drafts.map(({ row, year }, i) => ({ ...row, id: table.nextId + i, year: year ? Number(year) : null }));
    const next = { ...table, nextId: table.nextId + rows.length, rows: [...rows, ...table.rows] };
    try {
      writeTable(next, true);
    } catch {
      return setError(matchCopy[locale].invalid);
    }
    setBusy(true);
    setError('');
    // Recheck just the picked heads, one at a time. A failure never commits a prefix.
    for (const { note, title, suffix } of picks) {
      const result = await access.inspect(liveNote(note));
      if (!current()) return;
      if (
        result.state !== 'ready' ||
        result.revisionId !== note.target.revisionId ||
        result.sha256 !== note.target.sha256 ||
        result.title !== title
      ) {
        setBusy(false);
        const rest = picks.filter((p) => p.note !== note);
        setPicks(rest);
        setReview(false);
        setError(
          (suffix.trim().replace(/^· /u, '') || shortenIdentifier(note.target.documentId)) +
            ' · ' +
            (result.state === 'ready' ? words.changed : m.knowledge_private_unavailable()) +
            ' ' +
            words.again,
        );
        return;
      }
    }
    addNotes(next, words.action + ' · ' + rows.length);
  }

  const identifiers = picks.map((p) => p.note.target.documentId);
  const edited = picks.some((p) => p.draft);
  return (
    <section className="space-y-3 border-t border-border pt-4 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
          {review ? m.rw_knowledge_preview() : words.action}
        </h2>
        <span role="status">{busy ? ref.loading : copy.records + ' · ' + picks.length + ' / ' + limit}</span>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!review && <p>{words.guide}</p>}
      <div className={review ? '' : 'grid gap-5 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'}>
        <fieldset disabled={busy} hidden={review} className="min-w-0 space-y-3">
          <NotePicker browse={browse} current={current} choose={choose} />
        </fieldset>
        <form autoComplete="off" ref={form} onSubmit={(event) => event.preventDefault()}>
          <fieldset disabled={busy} className="min-w-0 space-y-3">
            {!review && !edited && (
              <div className="grid gap-2">
                <ChoiceField<Field>
                  wrap
                  label={words.map}
                  value={field}
                  onValueChange={setField}
                  items={[
                    { value: '', label: m.subject_compare_need_skip() },
                    { value: 'source', label: copy.source },
                    ...properties
                      .filter((p) => p.type === 'text')
                      .map((p) => ({ value: p.key, label: propertyLabel(p.name, copy) })),
                  ]}
                />
                <label className="flex min-h-10 cursor-pointer items-center gap-2">
                  <Checkbox checked={excerpt} onCheckedChange={(checked) => setExcerpt(checked === true)} />
                  {words.excerpt} → {copy.finding}
                </label>
              </div>
            )}
            {!review && edited && (
              <p>
                {words.map} ·{' '}
                {field === 'source'
                  ? copy.source
                  : (properties.find((p) => p.key === field)?.name ?? m.subject_compare_need_skip())}
                {excerpt && ' · ' + words.excerpt + ' → ' + copy.finding}
              </p>
            )}
            {review && (
              <p>
                <strong>{projectCopy[locale][destination]}</strong> · {words.transfer}
              </p>
            )}
            <div className={review ? 'grid gap-5 @3xl:grid-cols-2' : 'divide-y divide-border'}>
              {picks.map((item, index) => {
                const { note, title, notebook, duplicate, confirmed, suffix } = item;
                const id = shortenIdentifier(note.target.documentId, identifiers);
                const draft = drafts[index]!;
                return (
                  <article
                    key={note.notebookId + note.target.documentId}
                    className="min-w-0 space-y-2 border-t border-border py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">
                        {review && '#' + (table.nextId + index) + ' · '}
                        <bdi>{title + suffix}</bdi>
                      </h3>
                      <Button variant="ghost" type="button" className={knowledgeControl} onClick={() => change(index)}>
                        {m.notes_import_skip()}
                      </Button>
                    </div>
                    <p className="text-muted-foreground">
                      <bdi>{notebook}</bdi> ·{' '}
                      {!suffix && (
                        <>
                          <bdi>{id}</bdi> ·{' '}
                        </>
                      )}
                      {ref.exact}
                    </p>
                    {item.excerpt && (
                      <p dir="auto" className="whitespace-pre-wrap">
                        {item.excerpt}
                      </p>
                    )}
                    <NoteIdentity note={note} />
                    {duplicate && (
                      <div>
                        <p className="font-medium">
                          {copy.sameNote} · #{duplicate}
                        </p>
                        {!review && (
                          <label className="flex min-h-11 cursor-pointer items-center gap-2">
                            <Checkbox
                              checked={!!confirmed}
                              onCheckedChange={(v) => change(index, { confirmed: v === true })}
                            />
                            {words.another}
                          </label>
                        )}
                      </div>
                    )}
                    {review && (
                      <div className="space-y-3 [&_label]:grid [&_label]:gap-1.5 [&_label]:font-medium">
                        <RecordFields
                          {...draft}
                          properties={properties}
                          copy={copy}
                          setRow={(row) => change(index, { draft: { ...draft, row } })}
                          setYear={(year) => change(index, { draft: { ...draft, year } })}
                        />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </fieldset>
        </form>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {review ? (
          <Button
            className={knowledgeControl}
            variant="outline"
            disabled={busy}
            onClick={() => {
              setReview(false);
              setError('');
            }}
          >
            {words.action}
          </Button>
        ) : (
          <Button
            className={knowledgeControl}
            disabled={!ready || busy}
            onClick={() => {
              setError('');
              setReview(true);
            }}
          >
            {m.rw_knowledge_preview()} · {picks.length}
          </Button>
        )}
        {review && (
          <Button className={knowledgeControl} disabled={busy || !ready} onClick={() => void apply()}>
            {csv.apply} · {picks.length}
          </Button>
        )}
        <Button className={knowledgeControl} variant="ghost" onClick={cancel}>
          {edited ? copy.discard : m.editor_cancel()}
        </Button>
      </div>
    </section>
  );
}
