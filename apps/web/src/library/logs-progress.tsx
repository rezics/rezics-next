import { LibraryDisclosureSummary } from './disclosure-summary';
import { ResultEmptyState } from '../search/result-empty-state';
import { Exposure, useOperation } from '../kernel/exposure';
import { getLocale } from '../paraglide/runtime.js';
import { Link, useRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import type { ProgressDetailOrigin } from './progress-session';
import { m } from '../paraglide/messages.js';
import { csrfHeaders } from '../threads/composer';
import { publishProgressLog } from './logs-server';
import { RelativeTime } from './logs-relative-time';
import { logByline } from './log-contributor';
import type { PublishedLogPage } from './logs-read';
import {
  beginPublication,
  editPublication,
  publicationDraft,
  settlePublication,
  type PublicationDraft,
} from './logs-publication';
import { hasMeaningfulPublicationNote, usePublicationNoteDraftNavigation } from './publication-note-draft-navigation';
import type { ProgressSessionPage } from './progress-reads';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ContentItem } from '@rezics/ui/content-item';

export { RelativeTime } from './logs-relative-time';

const buttonClass = cn(
  buttonVariants({ variant: 'outline', size: 'sm' }),
  'h-auto min-h-11 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]',
);

// Private same-owner intent survives a retired read/operation view. This is never authority.
const publications = new WeakMap<object, PublicationDraft>();
function publicationLifetime(sessionId: string, originating?: ProgressDetailOrigin): PublicationDraft {
  const key = originating?.lifetime ?? originating;
  const retained = key ? publications.get(key) : undefined;
  if (retained?.sessionId === sessionId) return retained;
  const value = publicationDraft(sessionId);
  if (key) publications.set(key, value);
  return value;
}

function PublishLog({
  page,
  originating,
}: {
  page: Extract<ProgressSessionPage, { signedIn: true }>;
  originating?: ProgressDetailOrigin | undefined;
}) {
  const router = useRouter();
  const [, render] = useState(0);
  const owner = useRef<{ page: typeof page; originating: typeof originating; value: PublicationDraft } | null>(null);
  if (!owner.current || owner.current.originating !== originating || (!originating && owner.current.page !== page))
    owner.current = { page, originating, value: publicationLifetime(page.session.id, originating) };
  const lifetime = owner.current.value;
  const mounted = useRef(0);
  const guard = originating?.capture?.('published_log.create');
  const renderToken = {};
  const currentView = useRef<{ token: object; current: () => boolean } | null>(null);
  const isCurrent = () =>
    mounted.current > 0 &&
    owner.current?.value === lifetime &&
    owner.current.originating === originating &&
    (guard ? guard.isCurrent() : originating ? originating.isCurrent(true) : owner.current.page === page);
  currentView.current = { token: renderToken, current: isCurrent };
  const canHandle = () => currentView.current?.token === renderToken && isCurrent();
  usePublicationNoteDraftNavigation({
    identity: lifetime,
    state: {
      active: isCurrent(),
      dirty: hasMeaningfulPublicationNote(lifetime.note) && !lifetime.publishedId,
      locked: !!(lifetime.intent || lifetime.flight),
    },
    getState: () => ({
      active: isCurrent(),
      dirty: hasMeaningfulPublicationNote(lifetime.note) && !lifetime.publishedId,
      locked: !!(lifetime.intent || lifetime.flight),
    }),
    subscribe: (listener) => {
      lifetime.listeners.add(listener);
      return () => lifetime.listeners.delete(listener);
    },
    discard: () => editPublication(lifetime, ''),
  });

  useLayoutEffect(() => {
    mounted.current++;
    const notify = () => {
      // A retired completion may release its own physical latch. Only the current
      // observing view can reflect that settlement in the UI, after checking authority.
      if (owner.current?.value === lifetime && currentView.current?.current()) render((value) => value + 1);
    };
    lifetime.listeners.add(notify);
    return () => {
      mounted.current--;
      lifetime.listeners.delete(notify);
    };
  }, [lifetime]);
  function navigate(id: string) {
    if (!isCurrent()) return;
    try {
      window.location.assign(router.buildLocation({ to: '/logs/$id', params: { id } }).href);
    } catch {
      // A failed navigation is recovered by the retained Read log link. It is never
      // reported as a failed publication or recovered by another mutation.
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canHandle() || lifetime.flight) return;
    // A success observed during an authority pause remains a success. Explicitly
    // resuming it may navigate, but must never publish the same intent with a fresh key.
    if (lifetime.publishedId) {
      navigate(lifetime.publishedId);
      return;
    }
    const headers = guard ? guard.headers() : csrfHeaders();
    if (!headers) return;
    const attempt = beginPublication(lifetime, headers);
    if (!attempt) return;
    try {
      const result = await publishProgressLog({ data: attempt.intent, headers: attempt.credential });
      // Record the actual native outcome privately, even when this view has retired.
      // No replacement viewer can acquire this lifetime or its result.
      settlePublication(lifetime, attempt, result);
      if (result.ok) navigate(result.id);
    } catch {
      settlePublication(lifetime, attempt, { ok: false, reason: 'unavailable' });
    }
  }

  return (
    <details className="min-w-0 space-y-3 border-t border-border pt-3">
      <LibraryDisclosureSummary className="rounded-md">
        <h2 id="publish-log-heading" className="inline text-lg font-semibold">
          {m.library_logs_publish_heading()}
        </h2>
      </LibraryDisclosureSummary>
      <p className="max-w-prose text-sm text-muted-foreground">{m.library_journal_public_boundary()}</p>
      <p className="max-w-prose text-sm text-muted-foreground">{m.library_logs_description()}</p>
      {lifetime.publishedId ? (
        <p role="status">
          <Link
            to="/logs/$id"
            params={{ id: lifetime.publishedId }}
            className={buttonClass}
            onClick={(event) => {
              if (!canHandle()) event.preventDefault();
            }}
          >
            {m.library_logs_open()}
          </Link>
        </p>
      ) : (
        <form className="max-w-prose space-y-3" onSubmit={(event) => void submit(event)}>
          <label className="block space-y-1">
            <span className="text-sm font-medium">{m.library_logs_publish_note()}</span>
            <Textarea
              aria-label={m.library_logs_publish_note()}
              maxLength={1000}
              dir="auto"
              className="min-h-40 text-base leading-relaxed"
              readOnly={Boolean(lifetime.intent)}
              value={lifetime.note}
              onChange={(event) => {
                if (!canHandle()) return;
                editPublication(lifetime, event.target.value);
              }}
            />
          </label>
          {lifetime.failure ? (
            <p role="alert" className="rounded-lg border border-border bg-card p-3">
              {lifetime.failure === 'closed'
                ? m.platform_closed_message()
                : lifetime.failure === 'unavailable'
                  ? m.library_publication_unknown()
                  : m.library_logs_write_failed()}
            </p>
          ) : null}
          <Button
            type="submit"
            disabled={!!lifetime.flight}
            size="sm"
            className="h-auto min-h-11 max-w-full whitespace-normal"
          >
            {m.library_logs_publish()}
          </Button>
        </form>
      )}
    </details>
  );
}

function PublishedLogNote({ note }: { note: string }) {
  const [expanded, setExpanded] = useState(false);
  const noteId = useId();
  return (
    <div className="min-w-0 space-y-1">
      <p
        id={noteId}
        dir="auto"
        className={`max-w-prose leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] ${expanded ? 'relative z-10' : 'line-clamp-3'}`}
      >
        {note}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-auto min-h-11 max-w-full whitespace-normal text-start"
        aria-expanded={expanded}
        aria-controls={noteId}
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? m.library_progress_log_reader_collapse_note() : m.library_progress_log_reader_full_note()}
      </Button>
    </div>
  );
}

function PublishedLogs({
  page,
  sessionId,
  search,
  originating,
}: {
  page: PublishedLogPage;
  sessionId: string;
  search: { changes?: string; units?: string; logs?: string };
  originating?: ProgressDetailOrigin | undefined;
}) {
  const headingId = 'published-logs-heading';
  const canRead = useOperation('published_log.read');
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    // The supplied origin becomes current only after its owning view mounts.
    setMounted(true);
  }, []);
  const navigation = originating?.capture?.('published_log.list');
  const isCurrent = () => (navigation ? navigation.isCurrent() : originating ? originating.isCurrent() : true);
  const guardNavigation = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isCurrent()) event.preventDefault();
  };
  const sessionSearch = {
    ...(search.changes !== undefined ? { changes: search.changes } : {}),
    ...(search.units !== undefined ? { units: search.units } : {}),
  };
  const occurrences = new Map<string, number>();

  return (
    <section role="region" aria-labelledby={headingId} className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h2 id={headingId} className="text-xl font-semibold">
          {m.library_logs_heading()}
        </h2>
        <Exposure operation="published_log.list">
          <Link
            to="/library/logs"
            onClick={guardNavigation}
            className="inline-flex min-h-11 max-w-full items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {m.library_my_logs_heading()}
          </Link>
        </Exposure>
      </div>
      {page.logs.length ? (
        <ol className="divide-y">
          {page.logs.map((log) => {
            const occurrence = occurrences.get(log.id) ?? 0;
            occurrences.set(log.id, occurrence + 1);
            return (
              <ContentItem
                key={JSON.stringify([log.id, occurrence])}
                className="[&_h3]:[overflow-wrap:anywhere]"
                title={logByline(log, getLocale())}
                headingLevel={3}
                {...(canRead ? { href: `/${getLocale()}/logs/${encodeURIComponent(log.id)}` } : {})}
                metadata={<RelativeTime value={log.publishedAt} />}
                preview={log.note ? <PublishedLogNote note={log.note} /> : null}
              />
            );
          })}
        </ol>
      ) : (
        <ResultEmptyState
          locale={getLocale()}
          title={search.logs || page.next ? m.library_progress_log_reader_page_empty() : m.library_logs_empty()}
        />
      )}
      {(!originating || mounted) && isCurrent() && (search.logs || page.next) ? (
        <Exposure operation="published_log.list">
          <div className="flex flex-wrap gap-2">
            {search.logs ? (
              <Link
                to="/library/progress/$id"
                params={{ id: sessionId }}
                search={sessionSearch}
                onClick={guardNavigation}
                onAuxClick={guardNavigation}
                onContextMenu={guardNavigation}
                className={buttonClass}
              >
                {m.library_progress_log_reader_first_page()}
              </Link>
            ) : null}
            {page.next ? (
              <Link
                to="/library/progress/$id"
                params={{ id: sessionId }}
                search={{
                  logs: page.next,
                  ...sessionSearch,
                }}
                onClick={guardNavigation}
                onAuxClick={guardNavigation}
                onContextMenu={guardNavigation}
                className={buttonClass}
              >
                {m.library_logs_more()}
              </Link>
            ) : null}
          </div>
        </Exposure>
      ) : null}
    </section>
  );
}

export function ProgressLogs({
  progress,
  logs,
  search,
  originating,
}: {
  progress: ProgressSessionPage;
  logs: PublishedLogPage;
  search: { changes?: string; units?: string; logs?: string };
  originating?: ProgressDetailOrigin | undefined;
}) {
  const page = progress as Extract<ProgressSessionPage, { signedIn: true }>;
  return (
    <>
      <Exposure operation="published_log.create">
        <PublishLog page={page} originating={originating} />
      </Exposure>
      <PublishedLogs page={logs} sessionId={page.session.id} search={search} originating={originating} />
    </>
  );
}
