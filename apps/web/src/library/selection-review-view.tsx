import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { selectionIdentity, type SelectionIdentityItem } from './selection-identity';
import type { ShelfWorkContext } from './shelf/shelf-work-context/context';

export type SelectionReviewItem = Readonly<{
  subjectId: string;
  number?: number;
  title: string;
  state?: string;
  stateLabel?: string;
  audience?: 'private' | 'public';
  context?: ShelfWorkContext | null;
}>;

const reviewPageSize = 5;
type ReviewListProps = {
  items: readonly SelectionReviewItem[];
  labelledBy: string;
  summary?: ReactNode;
  requestedState?: string | undefined;
  peers?: readonly SelectionIdentityItem[] | undefined;
};

export function SelectionReviewList(props: ReviewListProps) {
  // A replacement selection starts with its own first page of results.
  return <ReviewItems key={JSON.stringify(props.items.map((item) => item.subjectId))} {...props} />;
}

function ReviewItems({ items, labelledBy, summary, requestedState, peers = [] }: ReviewListProps) {
  const [start, setStart] = useState(0);
  const end = Math.min(start + reviewPageSize, items.length);
  const paged = items.length > reviewPageSize;
  const id = useId();
  const identity = selectionIdentity([...items, ...peers]);
  return (
    <div className="min-w-0">
      {paged ? summary : null}
      {paged || summary ? (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
          {paged ? (
            <nav aria-label={labelledBy} className="flex items-center gap-2 py-1">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="ui-touch-target aria-disabled:cursor-default aria-disabled:opacity-50"
                aria-label={m.library_window_previous()}
                aria-controls={id}
                focusableWhenDisabled
                disabled={start === 0}
                onClick={() => setStart(Math.max(0, start - reviewPageSize))}
              >
                <ChevronLeftIcon aria-hidden className="rtl:rotate-180" />
              </Button>
              <span role="status" className="text-sm tabular-nums">
                {start + 1}–{end} / {items.length}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                className="ui-touch-target aria-disabled:cursor-default aria-disabled:opacity-50"
                aria-label={m.library_next_page()}
                aria-controls={id}
                focusableWhenDisabled
                disabled={end === items.length}
                onClick={() => {
                  if (end < items.length) setStart(end);
                }}
              >
                <ChevronRightIcon aria-hidden className="rtl:rotate-180" />
              </Button>
            </nav>
          ) : (
            summary
          )}
        </div>
      ) : null}
      <ol id={id} aria-label={labelledBy} start={start + 1} className="min-w-0 divide-y border-y text-sm">
        {items.slice(start, end).map((item, index) => (
          <li
            key={item.subjectId}
            data-selection-review-entry={item.subjectId}
            className="grid min-w-0 grid-cols-[1.5rem_minmax(0,1fr)] items-baseline gap-x-1 py-3"
          >
            <span aria-hidden className="text-xs text-muted-foreground tabular-nums">
              {item.number ?? start + index + 1}
            </span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              {identity(item)}
              {item.stateLabel ? (
                <bdi className="min-w-0 max-w-full wrap-anywhere text-muted-foreground">
                  {requestedState && item.state === requestedState
                    ? m.library_bulk_status_already({ status: item.stateLabel })
                    : item.stateLabel}
                </bdi>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function StatusAudience({ items, state }: { items: readonly SelectionReviewItem[]; state: string }) {
  const publicCount = items.filter((item) => item.audience === 'public').length;
  const privateCount = items.filter((item) => item.audience === 'private').length;
  return (
    <>
      <p>
        {items.length === publicCount + privateCount
          ? m.ai_handoff_status_effect({ publicCount, privateCount })
          : m.ai_handoff_status_unknown()}
      </p>
      {state === 'in_progress' && items.some((item) => item.state !== state) ? (
        <p>{m.ai_handoff_status_follow()}</p>
      ) : null}
    </>
  );
}

/** Compare the full reviewed selection, independently of the five titles currently visible. */
export function StatusChangeSummary({
  id,
  items,
  state,
  status,
  excluded = 0,
}: {
  id?: string;
  items: readonly SelectionReviewItem[];
  state: string;
  status: string;
  excluded?: number;
}) {
  const already = items.filter((item) => item.state === state).length;
  const known = items.every((item) => !!item.state);
  const single = items.length === 1 && items[0]?.stateLabel;
  return (
    <div id={id} role="status" aria-atomic="true" className="space-y-1 text-sm wrap-anywhere">
      <p className="font-medium">
        {single ? (
          <>
            {m.library_collection_selection_count({ count: 1 })} ·{' '}
            {already ? (
              m.library_bulk_status_no_change()
            ) : (
              <>
                <bdi>{single}</bdi> → <bdi>{status}</bdi>
              </>
            )}
          </>
        ) : (
          m.library_bulk_status_review_summary({ count: items.length, status })
        )}
      </p>
      {known && !single ? <p>{m.library_bulk_status_estimate({ changes: items.length - already, already })}</p> : null}
      <StatusAudience items={items} state={state} />
      {excluded > 0 ? <p>{m.library_selection_excluded({ count: excluded })}</p> : null}
    </div>
  );
}

export function SelectionReviewView({
  open,
  onOpenChange,
  items,
  excluded = 0,
  peers,
  correction,
  assistant,
  onSuggest,
  nextFocus,
  statusChoices,
  statusValue,
  statusAllowed,
  statusBlocked,
  pending,
  hydrated,
  episodeKey,
  onStatusChange,
  onReviewStatus,
  launcher,
  isCurrent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly SelectionReviewItem[];
  excluded?: number;
  peers?: readonly SelectionIdentityItem[];
  correction?: ReactNode;
  assistant?: ReactNode;
  onSuggest?: (() => void) | undefined;
  nextFocus?: () => HTMLElement | null;
  statusChoices: readonly { id: string; label: { text: string; lang: string } }[];
  statusValue: string;
  statusAllowed: boolean;
  statusBlocked: boolean;
  pending: boolean;
  hydrated: boolean;
  episodeKey: string;
  onStatusChange: (value: string) => void;
  onReviewStatus: () => void;
  launcher: RefObject<HTMLButtonElement | null>;
  isCurrent: () => boolean;
}) {
  const selectionStateSelectId = useId();
  const suggestionTrigger = useRef<HTMLButtonElement>(null);
  const wasSuggesting = useRef(false);
  const observedEpisodeKey = useRef(episodeKey);
  const episodeEpoch = useRef(0);
  if (observedEpisodeKey.current !== episodeKey) {
    observedEpisodeKey.current = episodeKey;
    episodeEpoch.current += 1;
  }
  const activeEpisode = useRef<{ key: string; epoch: number } | null>(
    open ? { key: episodeKey, epoch: episodeEpoch.current } : null,
  );
  const previousOpen = useRef(open);
  if (open && !previousOpen.current) activeEpisode.current = { key: episodeKey, epoch: episodeEpoch.current };
  previousOpen.current = open;
  const isCurrentEpisode = () =>
    activeEpisode.current?.key === episodeKey && activeEpisode.current.epoch === episodeEpoch.current;
  const current = open && isCurrentEpisode() && isCurrent();
  useLayoutEffect(() => {
    if (current && !assistant && wasSuggesting.current) suggestionTrigger.current?.focus();
    wasSuggesting.current = current && !!assistant;
  }, [current, assistant]);
  const selectedChoice = statusChoices.find((choice) => choice.id === statusValue);
  const canReviewStatus =
    statusAllowed && !statusBlocked && !pending && hydrated && !!selectedChoice && items.length > 0;
  const close = (next: boolean) => {
    if (!isCurrent() || (!next && !isCurrentEpisode())) return;
    onOpenChange(next);
  };
  const returnFocus = () => {
    const opener = launcher.current;
    if (!isCurrentEpisode() || !isCurrent() || !opener?.isConnected) return false;
    const next = nextFocus?.();
    if (next?.isConnected) return next;
    return opener;
  };
  const selectionStateOptions = [
    { value: null, label: m.library_selection_choose() },
    ...statusChoices.map((choice) => ({ value: choice.id, label: choice.label.text, lang: choice.label.lang })),
  ];
  const description = !statusAllowed
    ? m.library_selection_status_access()
    : statusBlocked
      ? m.library_selection_unknown()
      : !statusChoices.length
        ? m.library_selection_no_common()
        : items.length > reviewPageSize
          ? m.library_selection_review_pages()
          : m.library_selection_review_description();
  const summary = (
    <>
      {onSuggest && (
        <Button
          ref={suggestionTrigger}
          type="button"
          variant="outline"
          className="ui-control h-auto whitespace-normal"
          onClick={onSuggest}
        >
          {m.ai_handoff_status_title()}
        </Button>
      )}
      <SelectionReviewList
        items={items}
        labelledBy={m.library_selection_heading()}
        peers={peers}
        requestedState={statusAllowed ? selectedChoice?.id : undefined}
        summary={
          !statusAllowed || !selectedChoice ? (
            <p role="status" className="min-w-0 text-sm font-medium wrap-anywhere">
              {excluded > 0
                ? m.library_selection_page_count({ total: items.length + excluded, here: items.length })
                : m.library_collection_selection_count({ count: items.length })}
            </p>
          ) : undefined
        }
      />
      {statusAllowed ? (
        <section aria-label={m.library_menu_status()} className="space-y-2">
          <Field className="grid gap-2 text-sm">
            <FieldLabel id={`${selectionStateSelectId}-label`} htmlFor={selectionStateSelectId}>
              {items.length === 1 ? m.library_selection_state_single() : m.library_selection_state()}
            </FieldLabel>
            <Select<string, false>
              items={selectionStateOptions}
              disabled={!statusChoices.length || statusBlocked || pending || !hydrated}
              value={statusValue || null}
              onValueChange={(value) => onStatusChange(value ?? '')}
            >
              <SelectTrigger
                id={selectionStateSelectId}
                aria-labelledby={`${selectionStateSelectId}-label`}
                className="w-full"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {selectionStateOptions.map(({ value, label, ...itemProps }) => (
                    <SelectItem key={value ?? ''} value={value} {...itemProps}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          {selectedChoice ? (
            <StatusChangeSummary
              items={items}
              state={selectedChoice.id}
              status={selectedChoice.label.text}
              excluded={excluded}
            />
          ) : null}
          <Button className="ui-control w-full sm:w-auto" disabled={!canReviewStatus} onClick={onReviewStatus}>
            {m.library_bulk_status_review()}
          </Button>
        </section>
      ) : null}
      {correction}
    </>
  );

  return (
    <ResponsiveDialog
      open={current}
      onOpenChange={close}
      title={
        assistant
          ? m.ai_handoff_status_title()
          : items.length === 1
            ? m.library_selection_review()
            : m.library_selection_review_title()
      }
      description={assistant ? null : description}
      closeLabel={m.library_entry_reading_close()}
      className="sm:max-w-lg"
      finalFocus={returnFocus}
    >
      <div className="space-y-4">{current ? (assistant ?? summary) : null}</div>
    </ResponsiveDialog>
  );
}
