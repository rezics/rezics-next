import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { SelectionIdentityFacts, useSelectionIdentity } from './selection-identity';
import type { ShelfWorkContext } from './shelf-work-context/context';

export type SelectionReviewItem = Readonly<{
  subjectId: string;
  title: string;
  stateLabel?: string;
  context?: ShelfWorkContext | null;
}>;

const reviewPageSize = 5;
type ReviewListProps = {
  items: readonly SelectionReviewItem[];
  labelledBy: string;
  summary?: ReactNode;
};

export function SelectionReviewList(props: ReviewListProps) {
  // A replacement selection starts with its own first page and disclosure state.
  return <ReviewItems key={JSON.stringify(props.items.map((item) => item.subjectId))} {...props} />;
}

function ReviewItems({ items, labelledBy, summary }: ReviewListProps) {
  const [start, setStart] = useState(0);
  const end = Math.min(start + reviewPageSize, items.length);
  const paged = items.length > reviewPageSize;
  const { id, toggle, titleFor, showId } = useSelectionIdentity(items);
  return (
    <div className="min-w-0">
      {paged ? summary : null}
      {paged || summary || toggle ? (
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
          {toggle}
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
              {start + index + 1}
            </span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <bdi className="min-w-0 grow basis-36 font-semibold wrap-anywhere">{titleFor(item)}</bdi>
              {item.stateLabel ? (
                <bdi className="min-w-0 max-w-full wrap-anywhere text-muted-foreground">{item.stateLabel}</bdi>
              ) : null}
            </div>
            <div className="col-start-2 min-w-0">
              {showId(item) ? <SelectionIdentityFacts context={item.context} /> : null}
              <code dir="ltr" hidden={!showId(item)} className="text-xs wrap-anywhere text-muted-foreground select-all">
                {item.subjectId}
              </code>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function SelectionReviewView({
  open,
  onOpenChange,
  items,
  actionMeaning,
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
  actionMeaning?: ReactNode;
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
    // SelectionBar mounts separate desktop and phone actions. Stay in this live bar after a resize.
    if (opener.getClientRects().length) return opener;
    const actions = opener
      .closest('[role="region"]')
      ?.querySelectorAll<HTMLButtonElement>('[data-selection-review-opener]');
    return Array.from(actions ?? []).find((action) => action.getClientRects().length) ?? opener;
  };
  const selectionStateOptions = [
    { value: null, label: m.library_selection_choose() },
    ...statusChoices.map((choice) => ({ value: choice.id, label: choice.label.text, lang: choice.label.lang })),
  ];
  const description = !statusAllowed
    ? m.library_selection_status_unavailable()
    : statusBlocked
      ? m.library_selection_unknown()
      : !statusChoices.length
        ? m.library_selection_no_common()
        : m.library_selection_review_description();
  const summary = (
    <>
      <SelectionReviewList
        items={items}
        labelledBy={m.library_selection_heading()}
        summary={
          <p role="status" className="min-w-0 text-sm font-medium wrap-anywhere">
            {statusAllowed && actionMeaning
              ? actionMeaning
              : m.library_collection_selection_count({ count: items.length })}
          </p>
        }
      />
      {statusAllowed ? (
        <section aria-label={m.library_menu_status()} className="space-y-2">
          <Field className="grid gap-2 text-sm">
            <FieldLabel id={`${selectionStateSelectId}-label`} htmlFor={selectionStateSelectId}>
              {m.library_selection_state()}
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
          <Button className="ui-control w-full sm:w-auto" disabled={!canReviewStatus} onClick={onReviewStatus}>
            {m.library_bulk_status_review()}
          </Button>
        </section>
      ) : null}
    </>
  );

  return (
    <ResponsiveDialog
      open={current}
      onOpenChange={close}
      title={m.library_selection_review_title()}
      description={description}
      closeLabel={m.library_entry_reading_close()}
      className="sm:max-w-lg"
      finalFocus={returnFocus}
    >
      <div className="space-y-4">{current ? summary : null}</div>
    </ResponsiveDialog>
  );
}
