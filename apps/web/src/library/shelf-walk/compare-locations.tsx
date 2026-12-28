import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import type { CopiesOrigin } from '../copies-page';
import type { CopyItem } from '../copies-read';
import { InventoryLoan, useInventoryLoans } from '../copy-inventory-loans';
import { LibraryTitle } from '../title';
import { comparisonText } from './comparison-text';
import { compareCopy, type Suggestions } from './observation-file';
import { readPhysicalPage } from './read';
import { WALK_PAGES } from './walk';

type Progress = {
  pages: number;
  cursor: string | undefined;
  matched: Set<string>;
  recent: string[];
};

function first(): Progress {
  return { pages: 0, cursor: undefined, matched: new Set(), recent: [] };
}

// Keep only the current exceptions. Stop for review before crossing a page that has any.
async function compare(origin: CopiesOrigin, file: Suggestions, start: Progress, signal: AbortSignal) {
  const matched = new Set(start.matched);
  const recent = start.recent.slice();
  let { cursor, pages } = start;
  for (;;) {
    const page = await readPhysicalPage(origin, signal, cursor);
    if (page === 'failed' || page === 'forbidden') return page;
    if (page.cursorRestarted) return 'restart';
    const rows: CopyItem[] = [];
    for (const copy of page.copies) {
      if (!copy.subject) continue;
      const match = compareCopy(file, copy.id, copy.revision, copy.subject.id);
      if (!match?.item) continue;
      if (matched.has(match.item)) return 'restart';
      matched.add(match.item);
      if (copy.location !== file.location || match.changed) rows.push(copy);
    }
    pages++;
    if (cursor) recent.push(cursor);
    if (recent.length > WALK_PAGES) recent.shift();
    if (page.next !== null && (!page.next || recent.includes(page.next))) return 'restart';
    cursor = page.next ?? undefined;
    if (rows.length || !cursor || matched.size === file.items.size || pages - start.pages === WALK_PAGES)
      return { rows, progress: { matched, recent, cursor, pages } };
  }
}

const empty: CopyItem[] = [];

export function CompareLocations({
  origin,
  file,
  close,
  forbidden,
}: {
  origin: CopiesOrigin;
  file: Suggestions;
  close(): void;
  forbidden(): void;
}) {
  const [request, setRequest] = useState(first);
  const [result, setResult] = useState<Awaited<ReturnType<typeof compare>>>();
  const heading = useRef<HTMLHeadingElement>(null);
  const text = comparisonText();
  const locale = getLocale();
  const { viewer, isCurrent } = origin;
  useLayoutEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, [request]);
  useEffect(() => {
    const controller = new AbortController();
    const active = () => !controller.signal.aborted && isCurrent('copy.list');
    void compare(origin, file, request, controller.signal)
      .then((answer) => {
        if (!active()) return;
        if (answer === 'forbidden') forbidden();
        else setResult(answer);
      })
      .catch(() => {
        if (active()) setResult('failed');
      });
    return () => controller.abort();
  }, [request, file, viewer, isCurrent, locale]);
  const rows = typeof result === 'object' ? result.rows : empty;
  const loans = useInventoryLoans(origin, rows);
  const ids = rows.map(({ id }) => id);
  const progress = typeof result === 'object' ? result.progress : request;
  const remaining = file.items.size - progress.matched.size;
  function read(position: Progress) {
    if (!isCurrent('copy.list')) return;
    setResult(undefined);
    setRequest({ ...position });
  }
  return (
    <section className="space-y-3 text-sm">
      <h3 className="scroll-mt-24 text-base font-semibold" ref={heading} tabIndex={-1}>
        {text.compare}
      </h3>
      <p className="max-w-prose">{text.scope}</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button className="ui-control" variant="outline" onClick={close}>
          {m.library_move_return()}
        </Button>
        {result === 'failed' && (
          <Button className="ui-control" onClick={() => read(request)}>
            {m.subject_view_retry()}
          </Button>
        )}
        {result === 'restart' && (
          <Button className="ui-control" onClick={() => read(first())}>
            {m.library_collections_first_page()}
          </Button>
        )}
        {typeof result === 'object' && progress.cursor && remaining > 0 && (
          <Button className="ui-control" onClick={() => read(progress)}>
            {text.more}
          </Button>
        )}
      </div>
      {!result ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : result === 'restart' ? (
        <p role="alert">{text.restart}</p>
      ) : result === 'failed' ? (
        <p role="alert">{m.library_scan_unavailable()}</p>
      ) : (
        <p role="status" className="flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
          <span>{m.library_window_number({ page: progress.pages })}</span>
          <span>
            {text.matched}{' '}
            <b>
              {progress.matched.size} / {file.items.size}
            </b>
          </span>
          {remaining > 0 && (
            <span>
              {progress.cursor ? text.pending : text.unresolved} <b>{remaining}</b>
            </span>
          )}
        </p>
      )}
      {loans.notice}
      {rows.length > 0 && (
        <ul className="divide-y border-y">
          {rows.map((copy) => (
            <li key={copy.id} className="space-y-1 py-3">
              <div className="flex flex-wrap items-center gap-x-3">
                <strong>{copy.subject && <LibraryTitle label={copy.subject.label} locale={locale} />}</strong>
                <ResourceIdentifier value={copy.id} peers={ids} label={m.library_loans_copy_id()} />
              </div>
              {copy.note && <p className="whitespace-pre-wrap">{copy.note}</p>}
              <p className="font-medium">
                {copy.location === file.location ? (
                  text.changed
                ) : copy.location === null ? (
                  m.library_walk_unassigned()
                ) : (
                  <>
                    {text.elsewhere} · <bdi className="whitespace-pre-wrap">“{copy.location}”</bdi>
                  </>
                )}
              </p>
              <InventoryLoan loan={loans.forCopy(copy.id)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
