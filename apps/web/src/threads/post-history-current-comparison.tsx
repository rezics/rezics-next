import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { QueryClientContext } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref } from './exact-revision-href';
import { ExactRevisionView } from './exact-revision-view';
import { readExactRevision } from './exact-revision-read';
import { readExactRevisionVisit, type ExactRevisionVisit } from './exact-revision-caller';
import { historicalBindingCurrent, historicalReaderSource } from './historical-reader-provenance';
import type { ExactRevisionState } from './exact-revision';
import type { HistoryComparisonPair } from './post-history-lifetime';
import { projectPostReading } from './post-reference-list';

function changedLinkDestinations(selected: DocumentSnapshot, target: DocumentSnapshot) {
  // Use the reader's default disclosure. Truncated lists cannot establish that a destination is absent.
  const before = projectPostReading(selected).references;
  const after = projectPostReading(target).references;
  if (before.overflow || after.overflow) return m.post_history_comparison_links_limit();
  const left = new Set(before.entries.map(({ href }) => href));
  const right = new Set(after.entries.map(({ href }) => href));
  let shared = 0;
  for (const href of left) if (right.has(href)) shared++;
  if (shared === left.size && shared === right.size) return null;
  const number = new Intl.NumberFormat(getLocale());
  return m.post_history_comparison_links({
    selected: number.format(left.size - shared),
    compared: number.format(right.size - shared),
  });
}

function LinkChanges({ selected, target }: { selected: DocumentSnapshot; target: DocumentSnapshot }) {
  const message = useMemo(() => changedLinkDestinations(selected, target), [selected, target]);
  return message ? (
    <p role="status" className="text-sm font-medium">
      {message}
    </p>
  ) : null;
}

const noSubscription = () => () => {};
const noRevision = () => 0;

/** Read only the admitted immutable comparison address; no current-head or command read is added. */
export function HistoryComparisonReader({
  comparison: { destination: comparison, selected },
  isCurrent,
}: {
  comparison: HistoryComparisonPair;
  isCurrent: () => boolean;
}) {
  const client = useContext(QueryClientContext);
  const locale = getLocale();
  const pairId = useId();
  const [open, setOpen] = useState(false);
  const [visit, setVisit] = useState<ExactRevisionVisit>();
  const [fallback, setFallback] = useState<ExactRevisionState>({ state: 'loading' });
  const trigger = useRef<HTMLButtonElement>(null);
  const target = useRef<HTMLElement>(null);
  const generation = useRef(0);
  const live = useRef(false);
  const pending = useRef(false);
  const returnFocus = useRef(false);
  const identity = { postId: comparison.postId, revisionId: comparison.toRevisionId };
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      generation.current++;
    };
  }, []);
  useLayoutEffect(() => {
    if (!isCurrent()) return;
    if (open) target.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      trigger.current?.focus();
    }
  }, [open]);
  async function read() {
    if (!client || pending.current || !live.current || !isCurrent()) return;
    const ticket = ++generation.current;
    pending.current = true;
    if (open) target.current?.focus();
    setVisit(undefined);
    setFallback({ state: 'loading' });
    setOpen(true);
    const source = historicalReaderSource(client);
    const credentialMode = source.read().credentialMode;
    try {
      const result = await readExactRevisionVisit(client, identity, locale, credentialMode, (binding) =>
        readExactRevision({ data: { ...identity, locale, credentialMode, binding } }),
      );
      if (!live.current || !isCurrent() || ticket !== generation.current) return;
      // A superseded exact read can settle as loading. No other request will complete it here.
      if (result.page.state === 'loading') setFallback({ state: 'problem', status: 503, code: null });
      else if (historicalBindingCurrent(source, result.admission.binding, result.provenance.actualReader)) setVisit(result);
      else setFallback(result.page.state === 'problem' ? result.page : { state: 'unavailable', status: 404 });
    } catch {
      if (live.current && isCurrent() && ticket === generation.current)
        setFallback({ state: 'problem', status: 503, code: null });
    } finally {
      if (ticket === generation.current) pending.current = false;
    }
  }
  function close() {
    if (!live.current || !isCurrent()) return;
    generation.current++;
    pending.current = false;
    returnFocus.current = true;
    setOpen(false);
    setVisit(undefined);
  }
  const source = visit && client ? historicalReaderSource(client) : undefined;
  useSyncExternalStore(source?.subscribe ?? noSubscription, source?.revision ?? noRevision, noRevision);
  const comparisonCurrent = () =>
    !!visit &&
    !!source &&
    visit.admission.locale === locale &&
    visit.admission.identity.postId === identity.postId &&
    visit.admission.identity.revisionId === identity.revisionId &&
    historicalBindingCurrent(source, visit.admission.binding, visit.provenance.actualReader);
  const page: ExactRevisionState = !visit
    ? fallback
    : comparisonCurrent()
      ? visit.page
      : { state: 'unavailable', status: 404 };
  const ready =
    page.state === 'ready' && page.revision.id === identity.postId && page.revision.revisionId === identity.revisionId;
  if (selected.id !== comparison.postId || selected.revisionId !== comparison.fromRevisionId) return null;
  return (
    <div className="min-w-0 space-y-3" data-history-comparison="">
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className="h-auto max-w-full whitespace-normal"
        aria-expanded={open}
        onClick={() => void read()}
        disabled={!client || open}
      >
        {m.post_history_compare()}
      </Button>
      {open && isCurrent() ? (
        <section
          ref={target}
          tabIndex={-1}
          aria-label={m.post_history_compare()}
          className="space-y-3 border-t border-border pt-3"
        >
          {[
            { label: m.post_history_comparison_from(), revisionId: selected.revisionId, available: true },
            { label: m.post_history_comparison_to(), revisionId: identity.revisionId, available: ready },
          ].map(({ label, revisionId, available }, index) => (
            <div key={revisionId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <p id={`${pairId}-${index}`}>
                {label}: <span dir="ltr">{revisionId}</span>
              </p>
              {available ? (
                <a
                  href={exactRevisionHref({ postId: identity.postId, revisionId }, locale)}
                  aria-describedby={`${pairId}-${index}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm underline underline-offset-4"
                >
                  {m.revision_history_open_exact()}
                </a>
              ) : null}
            </div>
          ))}
          {ready ? <LinkChanges selected={selected.body} target={page.revision.body} /> : null}
          <Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={close}>
            {m.post_history_comparison_close()}
          </Button>
          <ExactRevisionView
            identity={identity}
            page={page}
            isReadingCurrent={() => isCurrent() && comparisonCurrent()}
            readingIdentity={comparison}
            onRetry={() => void read()}
          />
          {ready ? (
            <Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={close}>
              {m.post_history_comparison_done()}
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
