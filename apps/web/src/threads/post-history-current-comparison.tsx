import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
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
import type { HistoryComparison } from './post-history-context';

/** Read only the admitted immutable comparison address; no current-head or command read is added. */
export function HistoryComparisonReader({
  comparison,
  isCurrent,
}: {
  comparison: HistoryComparison;
  isCurrent: () => boolean;
}) {
  const client = useContext(QueryClientContext);
  const locale = getLocale();
  const destinationId = useId();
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
      if (historicalBindingCurrent(source, result.admission.binding, result.provenance.actualReader)) setVisit(result);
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
  const admitted =
    visit &&
    client &&
    historicalBindingCurrent(historicalReaderSource(client), visit.admission.binding, visit.provenance.actualReader);
  const page = admitted ? visit.page : fallback;
  const ready =
    page.state === 'ready' && page.revision.id === identity.postId && page.revision.revisionId === identity.revisionId;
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
          <p>
            {m.post_history_comparison_from()}: <span dir="ltr">{comparison.fromRevisionId}</span>
          </p>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <p id={destinationId}>
              {m.post_history_comparison_to()}: <span dir="ltr">{comparison.toRevisionId}</span>
            </p>
            {ready ? (
              <a
                href={exactRevisionHref(identity, locale)}
                aria-describedby={destinationId}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm underline underline-offset-4"
              >
                {m.revision_history_open_exact()}
              </a>
            ) : null}
          </div>
          <Button type="button" variant="outline" className="h-auto max-w-full whitespace-normal" onClick={close}>
            {m.post_history_comparison_close()}
          </Button>
          <ExactRevisionView
            identity={identity}
            page={page}
            isReadingCurrent={isCurrent}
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
