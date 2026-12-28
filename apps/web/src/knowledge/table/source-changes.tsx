import { useLayoutEffect, useRef, useState } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { knowledgeControl } from '../workspace';
import type { Selection } from './batch';
import type { TableCopy } from './copy';
import { exportCopy } from './csv-export-copy';
import { matchCopy } from './csv-match-copy';
import { useTableDeparture } from './editor';
import { useNoteAccess, type NoteAccess } from './note-access';
import { NoteIdentity, noteKind } from './note-review';
import { writeTable, type ResearchTable, type Study } from './records';
import { SourceChangeRow } from './source-change-row';
import { isCited, sourceReview, verifySource, type Comparison, type Replacement } from './source-comparison';
import { sourceCopy } from './source-copy';

type Props = {
  table: ResearchTable;
  matches: Study[];
  selected: Selection;
  copy: TableCopy;
  close: () => void;
  apply: (next: ResearchTable, message: string) => void;
};

const size = 10;

export function SourceChanges(props: Props) {
  const { key, access } = useNoteAccess();
  if (!access)
    return (
      <div className="space-y-2">
        <p role="alert">{m.knowledge_navigation_denied()}</p>
        <Button className={knowledgeControl} onClick={props.close}>
          {m.editor_cancel()}
        </Button>
      </div>
    );
  return <Review key={key} {...props} access={access} />;
}

function Review({ table, matches, selected, copy, close, apply, access }: Props & { access: NoteAccess }) {
  const locale = getLocale();
  const words = sourceCopy[locale];
  const labels = matchCopy[locale];
  const [page, setPage] = useState(1);
  const [outside, setOutside] = useState(false);
  const [results, setResults] = useState(new Map<number, Comparison | { state: 'stale' }>());
  const [choices, setChoices] = useState(new Map<number, Replacement>());
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [origin] = useState({ table, selected });
  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const records = table.rows.filter((row) => selected.has(row.id));
  const exact = records.filter(isCited);
  const visible = new Set(matches.map((row) => row.id));
  const start = (page - 1) * size;
  const rows = exact.slice(start, start + size);
  const hidden = rows.filter((row) => !visible.has(row.id)).length;
  const included = rows.filter((row) => outside || visible.has(row.id));
  const stale = origin.table !== table || origin.selected !== selected || records.length !== selected.size;
  const picked = rows.filter((row) => choices.has(row.id));
  const reviewing = results.size > 0;
  useTableDeparture(choices.size > 0, copy);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, [page, reviewing, error]);
  const current = () => active.current && access.current();
  function reset(next: number) {
    setResults(new Map());
    setChoices(new Map());
    setPage(next);
    setOutside(false);
    setError('');
  }

  async function check() {
    if (busy || stale || !current() || !included.length) return;
    setError('');
    const next = new Map<number, Comparison>();
    const compare = sourceReview({ ...access, current });
    for (const row of included) {
      setBusy(m.knowledge_reference_loading() + ' ' + (next.size + 1) + ' / ' + included.length);
      const result = await compare(row);
      if (!current()) return;
      next.set(row.id, result);
    }
    setResults(next);
    setBusy('');
  }

  async function update() {
    if (busy || stale || !current() || !picked.length) return;
    setError('');
    const next = {
      ...table,
      rows: table.rows.map((row) => (choices.has(row.id) ? { ...row, ...choices.get(row.id) } : row)),
    };
    try {
      writeTable(next, true);
    } catch {
      return setError(labels.invalid);
    }
    // Recheck the reviewed revisions before one table write. Keep unrelated proposals available.
    for (const [i, row] of picked.entries()) {
      setBusy(m.knowledge_reference_loading() + ' ' + (i + 1) + ' / ' + picked.length);
      const reviewed = results.get(row.id);
      const failure =
        reviewed?.state === 'changed'
          ? await verifySource(row, choices.get(row.id)!, reviewed, { ...access, current })
          : { state: 'stale' as const };
      if (!current()) return;
      if (failure) {
        const remaining = new Map(choices);
        remaining.delete(row.id);
        setChoices(remaining);
        setResults(new Map(results).set(row.id, failure));
        setError('#' + row.id + ' · ' + words.failed);
        setBusy('');
        return;
      }
    }
    apply(next, words.action + ' · ' + picked.length);
  }

  const count = (state: string) => [...results.values()].filter((r) => r.state === state).length;
  const control = knowledgeControl + ' whitespace-normal';
  return (
    <section className="space-y-3 border-t border-border pt-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-xl font-semibold">
          {words.action}
        </h2>
        <span>
          {exportCopy[locale].checked} · {records.length} · {m.knowledge_reference_exact()} · {exact.length}
        </span>
      </div>
      {stale && <p role="alert">{exportCopy[locale].stale}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {!reviewing ? (
        <p>
          {words.scope} {copy.readHint}
        </p>
      ) : (
        <p>{words.guide}</p>
      )}
      {records.length > exact.length && (
        <p className="text-muted-foreground">
          {m.notes_import_skipped()} · {records.length - exact.length} · {words.skipped}
        </p>
      )}
      {exact.length > size && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            {copy.order} · {start + 1}–{start + rows.length} / {exact.length}
          </p>
          {!busy && !choices.size && (
            <CataloguePageNavigation
              page={page}
              pages={Math.ceil(exact.length / size)}
              onPageChange={reset}
              labels={{
                navigation: copy.records,
                previous: m.prq_previous(),
                next: m.prq_next(),
                page: (number) => m.library_window_number({ page: number }),
              }}
            />
          )}
        </div>
      )}
      {!reviewing && !!hidden && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <Checkbox disabled={!!busy} checked={outside} onCheckedChange={(on) => setOutside(on === true)} />
          {exportCopy[locale].includeHidden} · {hidden}
        </label>
      )}
      {reviewing && (
        <p role="status" className="flex flex-wrap gap-x-5 gap-y-1 font-medium tabular-nums">
          <span>
            {words.newer} · {count('changed')}
          </span>
          <span>
            {words.current} · {count('current')}
          </span>
          <span>
            {words.unknown} · {results.size - count('changed') - count('current')}
          </span>
        </p>
      )}
      <fieldset
        disabled={!!busy || stale}
        className="min-w-0 divide-y divide-border border-y border-border [&_[role=checkbox]]:scroll-my-32 [&_button]:scroll-my-24"
      >
        {rows.map((row) => {
          const result = results.get(row.id);
          return (
            <article key={row.id} className="space-y-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <h3 className="text-base font-semibold">
                  #{row.id} · <bdi>{row.title}</bdi>
                </h3>
                {!visible.has(row.id) && <span>{copy.hidden}</span>}
                {result && (
                  <strong className={result.state === 'changed' ? 'text-primary' : ''}>
                    {result.state === 'changed'
                      ? words.newer
                      : result.state === 'current'
                        ? words.current
                        : words.unknown}
                  </strong>
                )}
              </div>
              {row.source && <p dir="auto">{row.source}</p>}
              {result?.state === 'changed' ? (
                <SourceChangeRow
                  row={row}
                  copy={copy}
                  result={result}
                  choice={choices.get(row.id)}
                  change={(choice) => {
                    const next = new Map(choices);
                    if (choice) next.set(row.id, choice);
                    else next.delete(row.id);
                    setChoices(next);
                  }}
                />
              ) : (
                <>
                  <p className="text-muted-foreground">
                    {noteKind(row.reference)} · <bdi>{shortenIdentifier(row.reference.target.documentId)}</bdi>
                    {result?.state === 'current' && (
                      <>
                        {' '}
                        · <bdi>{result.title}</bdi>
                      </>
                    )}
                    {result?.state === 'denied' && ' · ' + m.knowledge_navigation_denied()}
                    {result?.state === 'unavailable' && ' · ' + m.knowledge_reference_unavailable()}
                    {result?.state === 'stale' && ' · ' + m.knowledge_history_stale()}
                    {!result && !outside && !visible.has(row.id) && ' · ' + m.notes_import_skipped()}
                  </p>
                  <NoteIdentity note={row.reference} />
                </>
              )}
            </article>
          );
        })}
      </fieldset>
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-border bg-background py-2">
        {busy ? (
          <span role="status">{busy}</span>
        ) : reviewing ? (
          <>
            <Button disabled={!choices.size || stale} className={control} onClick={() => void update()}>
              {labels.apply} · {choices.size}
            </Button>
            {!choices.size && (
              <Button className={control} variant="outline" onClick={() => reset(page)}>
                {m.knowledge_retry()}
              </Button>
            )}
          </>
        ) : (
          <Button className={control} disabled={!included.length || stale} onClick={() => void check()}>
            {words.check} · {included.length}
          </Button>
        )}
        <Button className={control} variant="ghost" onClick={close}>
          {choices.size ? copy.discard : m.editor_cancel()}
        </Button>
      </div>
    </section>
  );
}
