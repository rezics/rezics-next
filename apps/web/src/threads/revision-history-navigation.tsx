import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Menu } from '@rezics/ui/menu';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { HistoryPage, HistoryView } from './post-history-lifetime';
import { RevisionSummaryRow } from './revision-history-entry';
import { projectRevisionSummaries } from './revision-history-summary';

type FocusIntent = { index: number; source: Element | null };
type ReturnSelection = {
  postId: string;
  revisionId: string;
  pageGeneration: number;
  focusOwned: () => boolean;
};

type RevisionHistoryNavigationProps = {
  currentRevisionId?: string | undefined;
  entries: HistoryView['revisions'];
  authors: HistoryPage['authors'];
  mentions: HistoryPage['mentions'];
  subjects: HistoryPage['subjects'];
  reviewVotes: HistoryPage['reviewVotes'];
  now: string;
  viewerId?: string | undefined;
  review: boolean;
  active: boolean;
  hasMore: boolean;
  /** The existing disclosure, rather than a matching identity tuple, admits local callbacks. */
  isCurrent: () => boolean;
  boundaryRevisionId?: string | null | undefined;
  openExactRevision?: ((postId: string, revisionId: string) => void) | undefined;
  returnSelection?: ReturnSelection | undefined;
};

const navigationAction = 'ui-control text-start';

/**
 * Page-local inspection of supplied entries. No read function or QueryClient is owned here.
 * The parent keys this subtree by connection and its own retiring lifetime.
 * State is one selected index and one transient focus intent, independent of history length.
 */
export function RevisionHistoryNavigation(props: RevisionHistoryNavigationProps) {
  const {
    entries,
    authors,
    mentions,
    subjects,
    reviewVotes,
    now,
    viewerId,
    review,
    active,
    hasMore,
    isCurrent,
    boundaryRevisionId,
    openExactRevision,
    returnSelection,
  } = props;
  const locale = getLocale();
  const prefix = `history-inspection-${useId().replaceAll(':', '')}`;
  const helpId = `${prefix}-help`;
  const showNavigator = entries.length > 5;
  const statusId = `${prefix}-status`;
  const [selected, setSelected] = useState<number | null>(null);
  const [restored, setRestored] = useState(false);
  const [destination, setDestination] = useState('');
  const focusIntent = useRef<FocusIntent | null>(null);
  const handledReturn = useRef<string | undefined>(undefined);
  const live = useRef(false);
  const current = useRef({ active, isCurrent, length: entries.length, selected });
  current.current = { active, isCurrent, length: entries.length, selected };
  const summaries = useMemo(() => projectRevisionSummaries(entries, authors, locale), [entries, authors, locale]);
  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  const inspecting = selected !== null && selected < summaries.length ? selected : null;

  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      focusIntent.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (!active) focusIntent.current = null;
  }, [active]);

  useLayoutEffect(() => {
    if (!returnSelection || !active || !isCurrent()) return;
    const key = `${returnSelection.pageGeneration}:${returnSelection.postId}:${returnSelection.revisionId}`;
    if (handledReturn.current === key) return;
    handledReturn.current = key;
    const index = entries.findIndex(
      ({ revision }) => revision.id === returnSelection.postId && revision.revisionId === returnSelection.revisionId,
    );
    if (index < 0) return;
    setRestored(true);
    setSelected(index);
    setDestination(String(index));
    if (returnSelection.focusOwned()) {
      const heading = document.getElementById(`${prefix}-inspect-${index}-heading`);
      heading?.focus();
      // The inspector expands after selection. Keep the focused version visible in the resized sheet.
      if (heading)
        window.requestAnimationFrame(() => {
          if (heading.isConnected && document.activeElement === heading && isCurrent())
            heading.scrollIntoView?.({ block: 'center', behavior: 'instant' });
        });
    }
  }, [
    active,
    entries,
    isCurrent,
    prefix,
    returnSelection?.pageGeneration,
    returnSelection?.postId,
    returnSelection?.revisionId,
  ]);

  useLayoutEffect(() => {
    const intent = focusIntent.current;
    focusIntent.current = null;
    if (!intent || !active || !isCurrent() || document.activeElement !== intent.source) return;
    document.getElementById(`${prefix}-inspect-${intent.index}`)?.focus();
  }, [selected, active, isCurrent, prefix]);

  function ownsInteraction() {
    const owner = current.current;
    return live.current && owner.active && owner.isCurrent();
  }

  function inspect(index: number, handoff = false) {
    if (!ownsInteraction() || !Number.isSafeInteger(index) || index < 0 || index >= current.current.length) return;
    if (index !== current.current.selected) setRestored(false);
    focusIntent.current = handoff ? { index, source: document.activeElement } : null;
    // Jumping to the inspected row still needs a focus handoff even when React can retain the same index.
    if (index === selected && handoff) {
      focusIntent.current = null;
      document.getElementById(`${prefix}-inspect-${index}`)?.focus();
    }
    setSelected(index);
    setDestination(String(index));
  }

  function collapse(index: number) {
    if (!ownsInteraction() || current.current.selected !== index) return;
    focusIntent.current = null;
    const trigger = document.getElementById(`${prefix}-inspect-${index}`);
    const inspector = document.getElementById(`${prefix}-detail-${index}`);
    // Do not steal focus from another control when a retained callback runs after focus moved away.
    if (inspector?.contains(document.activeElement)) trigger?.focus();
    setRestored(false);
    setSelected(null);
  }

  function moveFocus(event: KeyboardEvent<HTMLOListElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.hasAttribute('data-history-inspect') || !ownsInteraction()) return;
    const index = Number(target.dataset.historyInspect);
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = Math.min(summaries.length - 1, index + 1);
        break;
      case 'ArrowUp':
        next = Math.max(0, index - 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = summaries.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    document.getElementById(`${prefix}-inspect-${next}`)?.focus();
  }

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 [overflow-wrap:anywhere]">
        <p className="text-sm font-medium">{m.revision_history_loaded({ count: number(summaries.length) })}</p>
        <p id={helpId} hidden>
          {m.revision_history_loaded_help()}
        </p>
        <Menu
          title={m.revision_history_about()}
          trigger={
            <Button
              variant="link"
              size="sm"
              type="button"
              className="ui-control-sm max-w-full whitespace-normal text-muted-foreground underline underline-offset-4"
            >
              {m.revision_history_about()}
            </Button>
          }
          content={
            <div className="max-w-sm space-y-2 text-sm">
              <p>{m.revision_history_loaded_help()}</p>
              <p>{m.revision_history_keyboard_help()}</p>
              {openExactRevision ? <p>{m.revision_history_return_help()}</p> : null}
              {hasMore ? <p>{m.revision_history_more_help()}</p> : null}
            </div>
          }
        />
        {showNavigator ? (
          <nav
            aria-label={m.revision_history_navigator()}
            aria-describedby={helpId}
            className="flex min-w-0 basis-full flex-wrap items-end gap-2"
          >
            <div className="flex min-w-0 grow basis-52 flex-wrap items-end gap-2">
              <div className="grid min-w-0 flex-1 gap-1">
                <label htmlFor={`${prefix}-destination`} className="sr-only">
                  {m.revision_history_choose()}
                </label>
                <SharedSelect.Select
                  value={destination || null}
                  items={[
                    { value: null, label: m.revision_history_choose_placeholder() },
                    ...summaries.map((summary) => ({
                      value: String(summary.index),
                      label: m.thread_history_version({ number: number(summary.index + 1) }),
                    })),
                  ]}
                  onValueChange={(value) => {
                    if (ownsInteraction()) setDestination(value ?? '');
                  }}
                >
                  <SharedSelect.SelectTrigger
                    id={`${prefix}-destination`}
                    aria-describedby={helpId}
                    className="w-full min-w-0 max-w-full"
                  >
                    <SharedSelect.SelectValue />
                  </SharedSelect.SelectTrigger>
                  <SharedSelect.SelectContent>
                    <SharedSelect.SelectGroup>
                      <SharedSelect.SelectItem value={null}>
                        {m.revision_history_choose_placeholder()}
                      </SharedSelect.SelectItem>
                      {summaries.map((summary) => (
                        <SharedSelect.SelectItem key={summary.revisionId} value={String(summary.index)}>
                          {m.thread_history_version({ number: number(summary.index + 1) })}
                        </SharedSelect.SelectItem>
                      ))}
                    </SharedSelect.SelectGroup>
                  </SharedSelect.SelectContent>
                </SharedSelect.Select>
              </div>
              <Button
                type="button"
                variant="outline"
                className={navigationAction}
                disabled={destination === ''}
                onClick={() => inspect(Number(destination), true)}
              >
                {m.revision_history_go()}
              </Button>
            </div>
            {inspecting !== null ? (
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-control"
                  aria-label={m.revision_history_previous()}
                  title={m.revision_history_previous()}
                  disabled={inspecting === 0}
                  onClick={() => inspect(inspecting - 1, true)}
                >
                  <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ui-control"
                  aria-label={m.revision_history_next()}
                  title={m.revision_history_next()}
                  disabled={inspecting === summaries.length - 1}
                  onClick={() => inspect(inspecting + 1, true)}
                >
                  <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
                </Button>
              </div>
            ) : null}
          </nav>
        ) : null}
        <p id={statusId} role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {inspecting === null
            ? m.revision_history_none()
            : m.revision_history_inspecting({ number: number(inspecting + 1), count: number(summaries.length) })}
        </p>
      </div>
      <ol
        aria-label={m.thread_history_heading()}
        aria-describedby={helpId}
        className="min-w-0 divide-y divide-border/60"
        onKeyDown={moveFocus}
      >
        {summaries.map((summary) => {
          const entry = entries[summary.index]!;
          return (
            <RevisionSummaryRow
              key={summary.revisionId}
              summary={summary}
              currentVersion={summary.revisionId === props.currentRevisionId}
              entry={entry}
              active={active}
              isCurrent={ownsInteraction}
              expanded={inspecting === summary.index}
              restored={restored && returnSelection?.revisionId === summary.revisionId}
              triggerId={`${prefix}-inspect-${summary.index}`}
              inspectorId={`${prefix}-detail-${summary.index}`}
              mentions={mentions}
              subjects={subjects}
              currentVotes={viewerId === entry.revision.authorId ? reviewVotes : undefined}
              currentVote={viewerId === entry.revision.authorId ? reviewVotes[entry.revision.id] : undefined}
              inspectorAuthor={
                entry.revision.availability === 'available' ? authors?.[entry.revision.authorId] : entry.summaryAuthor
              }
              now={now}
              review={review}
              focusBoundary={
                boundaryRevisionId === summary.revisionId || returnSelection?.revisionId === summary.revisionId
              }
              {...(openExactRevision ? { openExactRevision } : {})}
              onInspect={() => inspect(summary.index)}
              onCollapse={() => collapse(summary.index)}
              onNavigate={
                showNavigator
                  ? () => {
                      if (ownsInteraction()) document.getElementById(`${prefix}-destination`)?.focus();
                    }
                  : undefined
              }
            />
          );
        })}
      </ol>
    </>
  );
}
