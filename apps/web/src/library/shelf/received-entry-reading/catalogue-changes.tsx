import { useContext, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readSparseWindows } from '../../../search/read-sparse-windows';
import { loadRecordChanges, type RecordChanges } from '../../../features/catalogue/recent-subject-changes';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { PersonalShelfOrigin, type ShelfOrigin } from '../personal-shelf-origin';
import type { ShelfRow } from '../shelf-rows';
import { revisionAfter, revisionWindow, type RevisionWindow } from './revision-window';

type Visit = { locale: Locale; isCurrent: () => boolean };

export function EntryCatalogueChanges({ row, locale, isCurrent }: Visit & { row: ShelfRow }) {
  const origin = useContext(PersonalShelfOrigin);
  const viewer = origin?.viewer();
  const [open, setOpen] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const { entry } = row;
  if (
    !origin ||
    !viewer ||
    !isCurrent() ||
    !entry.incarnationId ||
    !entry.subjectId ||
    entry.subject?.id !== entry.subjectId ||
    row.conflict ||
    row.unknownIntent ||
    row.unknownLabelIntent ||
    row.unknownRemove ||
    row.failure
  )
    return null;
  const current = () => isCurrent() && origin.viewer() === viewer;
  return (
    <details
      ref={disclosure}
      className="min-w-0 border-b pb-1 text-sm"
      onToggle={(event) => setOpen(event.currentTarget.open && current())}
    >
      <LibraryDisclosureSummary
        className="w-fit font-medium"
        onClick={(event) => {
          if (!current()) event.preventDefault();
        }}
      >
        {m.library_entry_catalogue_changes({}, { locale })}
      </LibraryDisclosureSummary>
      {open && (
        <Revisions
          key={JSON.stringify([viewer, entry.subjectId, entry.incarnationId, locale])}
          id={entry.subjectId}
          locale={locale}
          origin={origin}
          viewer={viewer}
          isCurrent={() => !!disclosure.current?.open && current()}
        />
      )}
    </details>
  );
}

type Result = {
  state: ReturnType<typeof revisionWindow>['state'] | 'loading' | 'invalid';
  page?: RevisionWindow | undefined;
  head?: number;
};

function resultMessage(result: Result | undefined, locale: Locale) {
  if (!result) return null;
  const options = { locale };
  const { page } = result;
  switch (result.state) {
    case 'loading':
      return m.changes_loading({}, options);
    case 'invalid':
      return m.library_entry_catalogue_invalid({}, options);
    case 'ahead':
      return m.library_entry_catalogue_ahead({ revision: String(result.head) }, options);
    case 'denied':
      return m.changes_denied({}, options);
    case 'restart':
      return m.library_entry_catalogue_restart({}, options);
    case 'retry':
      return page ? m.changes_more_unavailable({}, options) : m.changes_unavailable({}, options);
    case 'ready':
      if (!page || page.added) return null;
      if (page.next) return m.changes_empty_page({}, options);
      return page.after === page.through
        ? m.library_entry_catalogue_same({}, options)
        : m.library_entry_catalogue_end({}, options);
  }
}

function Revisions({
  id,
  locale,
  isCurrent,
  origin,
  viewer,
}: Visit & { id: string; origin: ShelfOrigin; viewer: string }) {
  const options = { locale };
  const field = useId();
  const request = useRef<AbortController | null>(null);
  const recent = useRef<RecordChanges[]>([]);
  const [automatic, setAutomatic] = useState(true);
  const [input, setInput] = useState('');
  const [result, setResult] = useState<Result>();
  const state = result?.state;
  const page = result?.page;
  const loading = state === 'loading';
  const focus = usePageResultFocus(id);
  const boundary = useRef<HTMLParagraphElement>(null);
  const first = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    if (result && !loading && isCurrent())
      focus.settle(state === 'ready' ? (first.current ?? boundary.current) : boundary.current);
  }, [result]);

  useVisibleRead(input, automatic && !result ? (input ? 350 : 0) : null, () => void check(undefined, undefined, true));

  function reset() {
    request.current?.abort();
    request.current = null;
    focus.settle(null);
    setResult(undefined);
  }
  async function check(opener?: HTMLElement, previous?: RevisionWindow, reuse = false) {
    if (request.current || !isCurrent()) return;
    if (opener) focus.capture(opener);
    const after = revisionAfter(input);
    if (after === undefined) return setResult({ state: 'invalid' });
    const control = new AbortController();
    request.current = control;
    setResult({ state: 'loading', page: previous });
    const current = () => request.current === control && isCurrent();
    // Only the first turn is needed when changing the local lower bound.
    const cache = reuse && !previous ? recent.current : [];
    const fresh: RecordChanges[] = [];
    let retained = previous;
    try {
      const turn = await readSparseWindows<ReturnType<typeof revisionWindow>>({
        cursor: previous?.next ?? null,
        signal: control.signal,
        current,
        read: async (cursor, signal) => {
          const headers = origin.headers();
          if (!headers.get('X-CSRF-Token')) return { state: 'denied' };
          const read =
            cache[fresh.length] ??
            (await loadRecordChanges({
              data: { id, locale, expectedReader: viewer, ...(cursor ? { cursor } : {}) },
              signal,
              headers,
            }).catch(() => ({ kind: 'unavailable' }) as const));
          fresh.push(read);
          const value = revisionWindow(read, id, locale, after, retained);
          if (value.state === 'ready') retained = value.page;
          return value;
        },
        next: (value) => (value.state === 'ready' && !value.page.added ? value.page.next : null),
      });
      if (!current()) return;
      const next = turn.value;
      if (next.state === 'ready' || next.state === 'ahead') {
        if (!previous) recent.current = fresh;
        if (next.state === 'ready' && next.page.latest > next.page.through) recent.current = [];
        setAutomatic(true);
      } else {
        recent.current = [];
        setAutomatic(false);
      }
      setResult(next.state === 'retry' ? { state: 'retry', page: retained } : next);
    } catch {
      if (!current()) return;
      recent.current = [];
      setAutomatic(false);
      setResult({ state: 'retry', page: retained });
    } finally {
      if (request.current === control) request.current = null;
    }
  }

  function guard(event: MouseEvent<HTMLAnchorElement>) {
    if (!isCurrent()) event.preventDefault();
  }

  const invalid = state === 'invalid' || state === 'ahead';
  const message = resultMessage(result, locale);
  return (
    <div className="min-w-0 space-y-2 pt-1 pb-3 wrap-anywhere">
      <p id={field + '-hint'} className="max-w-prose text-muted-foreground">
        {m.library_entry_catalogue_hint({}, options)}
      </p>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label htmlFor={field}>{m.library_entry_catalogue_after({}, options)}</label>
        <Input
          id={field}
          className="ui-control w-28"
          autoComplete="off"
          inputMode="numeric"
          dir="ltr"
          value={input}
          aria-invalid={invalid}
          aria-describedby={field + (invalid ? '-error' : '-hint')}
          onChange={(event) => {
            reset();
            setInput(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void check(event.currentTarget, undefined, !result);
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          aria-disabled={loading}
          onClick={(event) => void check(event.detail === 0 ? event.currentTarget : undefined)}
        >
          {page
            ? m.library_entry_catalogue_recheck({}, options)
            : state === 'retry'
              ? m.changes_retry({}, options)
              : m.library_entry_catalogue_check({}, options)}
        </Button>
      </div>
      {page && (
        <>
          <p className="font-medium">{m.library_entry_catalogue_head({ revision: String(page.through) }, options)}</p>
          {page.latest > page.through && (
            <p>{m.library_entry_catalogue_newer({ revision: String(page.latest) }, options)}</p>
          )}
          {page.gap && <p>{m.library_entry_catalogue_gap({}, options)}</p>}
          {page.truncated && <p>{m.library_entry_catalogue_window({}, options)}</p>}
          {page.rows.length > 0 && (
            <ul className="divide-y divide-border">
              {page.rows.map(({ revision, label, href }, index) => (
                <li key={revision}>
                  <a
                    className="ui-control inline-flex max-w-full scroll-m-36 items-center gap-2 text-destination underline-offset-4 hover:underline focus-visible:underline"
                    href={href}
                    ref={index === page.rows.length - page.added ? first : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={guard}
                    onAuxClick={guard}
                  >
                    <span>
                      {m.changes_revision({ revision: String(revision) }, options)} · {label}
                    </span>
                    <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                    <span className="sr-only"> {m.revision_history_new_tab({}, options)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {message && (
        <p id={field + '-error'} className="scroll-m-36" ref={boundary} role="status" tabIndex={-1}>
          {message}
        </p>
      )}
      {page?.next && (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          aria-disabled={loading}
          onClick={(event) => void check(event.detail === 0 ? event.currentTarget : undefined, page)}
        >
          {state === 'retry' ? m.changes_retry({}, options) : m.changes_more({}, options)}
        </Button>
      )}
    </div>
  );
}
