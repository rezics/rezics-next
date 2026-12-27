import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { HandoffRead, OrderPage, OrderRow } from './manuscript-handoff-contract';
import { orderCopy } from './manuscript-order-copy';
import { titleCopy } from './manuscript-title-copy';

type Props = {
  bookReference: string;
  view: Extract<HandoffRead, { scope: 'order' }> & { pages: OrderPage[] };
  locale: Locale;
  busy: boolean;
  saved: boolean;
  navigate(pages: OrderPage[]): void;
  swap: ((firstOccurrenceId: string, secondOccurrenceId: string) => void) | null;
};

/** Positions belong to the complete outline. Two occurrences can have exactly the same label. */
function Position({
  row,
  locale,
  peers,
  ordinal = row.ordinal,
}: {
  row: OrderRow;
  locale: Locale;
  peers: string[];
  ordinal?: number;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-baseline gap-3 py-2">
      <span className="max-w-1/2 shrink-0 text-sm text-muted-foreground tabular-nums wrap-anywhere">{ordinal + 1}</span>
      <div className="grid min-w-0 gap-0.5">
        <bdi className="studio-break">{row.title}</bdi>
        {peers.length > 1 && (
          <ResourceIdentifier
            locale={locale}
            label={m.studio_draft_point_occurrence({}, { locale })}
            value={row.occurrenceId}
            peers={peers}
          />
        )}
      </div>
    </div>
  );
}

export function OrderList({
  bookReference,
  view: { items, pages, nextCursor },
  locale,
  saved,
  busy,
  navigate,
  swap,
}: Props) {
  const options = { locale };
  const copy = orderCopy[locale];
  const heading = useId();
  const firstLine = useRef<HTMLHeadingElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const previous = useRef(pages);
  // A chapter can be withheld while the structure revision stays the same.
  // A resumed review can display only a pair still present on the current page.
  const [choice, select] = useState<{ first: string; second: string } | null>(null);
  const index = choice
    ? items.findIndex(
        (item, i) =>
          item.canSwapNext && item.occurrenceId === choice.first && items[i + 1]?.occurrenceId === choice.second,
      )
    : -1;
  const selected = index >= 0 ? choice : null;
  if (choice && !selected) select(null);
  const first = selected ? items[index] : undefined;
  const second = selected ? items[index + 1] : undefined;
  const peers = (row: OrderRow) => items.filter((item) => item.title === row.title).map((item) => item.occurrenceId);
  useEffect(() => {
    if (selected !== null) review.current?.focus();
    else if (trigger.current) {
      trigger.current.focus();
      trigger.current = null;
    }
  }, [selected]);
  useEffect(() => {
    if (saved || previous.current !== pages) firstLine.current?.focus();
    previous.current = pages;
  }, [pages, saved]);
  return (
    <section aria-labelledby={heading} className="grid min-w-0 gap-3">
      <h2
        id={heading}
        aria-describedby={bookReference}
        ref={firstLine}
        tabIndex={-1}
        className="font-semibold outline-offset-4"
      >
        {!swap
          ? titleCopy[locale].preview
          : saved && !selected
            ? copy.saved
            : m.studio_book_outline_heading({}, options)}
      </h2>
      <p className="studio-help">{!swap ? copy.scope : selected ? copy.review : copy.editorScope}</p>
      {first && second && swap && (
        <div className="studio-stack">
          <h3 className="font-semibold outline-offset-4" tabIndex={-1} ref={review} aria-describedby={bookReference}>
            {m.access_review_current({}, options)}
          </h3>
          <div>
            <Position row={first} locale={locale} peers={peers(first)} />
            <Position row={second} locale={locale} peers={peers(second)} />
          </div>
          <h3 className="font-semibold">{m.access_review_proposed({}, options)}</h3>
          <div className="border-s-2 border-primary ps-3">
            <Position row={second} ordinal={first.ordinal} locale={locale} peers={peers(second)} />
            <Position row={first} ordinal={second.ordinal} locale={locale} peers={peers(first)} />
          </div>
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              disabled={busy}
              aria-describedby={bookReference}
              onClick={() => swap(first.occurrenceId, second.occurrenceId)}
            >
              {copy.save}
            </Button>
            <Button className="ui-control" variant="ghost" type="button" disabled={busy} onClick={() => select(null)}>
              {m.access_cancel({}, options)}
            </Button>
          </div>
        </div>
      )}
      <div hidden={!!selected}>
        <ol className="grid min-w-0 gap-1">
          {items.map((row, index) => {
            const next = items[index + 1];
            const range = next ? row.ordinal + 1 + ' ↔ ' + (next.ordinal + 1) : '';
            return (
              <li
                key={row.occurrenceId}
                className={
                  'flex min-w-0 items-center justify-between gap-3 ' +
                  (index && !items[index - 1]?.canSwapNext ? 'border-t pt-2' : '')
                }
              >
                <Position row={row} locale={locale} peers={peers(row)} />
                {row.canSwapNext &&
                  next &&
                  (swap ? (
                    <Button
                      type="button"
                      className="ui-control h-auto max-w-1/2 shrink-0 py-2 whitespace-normal tabular-nums wrap-anywhere"
                      variant="outline"
                      disabled={busy}
                      onClick={(event) => {
                        trigger.current = event.currentTarget;
                        select({ first: row.occurrenceId, second: next.occurrenceId });
                      }}
                    >
                      {copy.swap} {range}
                    </Button>
                  ) : (
                    <span className="max-w-1/2 shrink-0 text-sm text-muted-foreground tabular-nums wrap-anywhere">
                      {range}
                    </span>
                  ))}
              </li>
            );
          })}
        </ol>
        {!items.length && (
          <p className="py-2" role="status">
            {copy.empty}
          </p>
        )}
        {!!(pages.length || nextCursor) && (
          <div className="studio-action-row mt-3">
            {pages.length > 0 && (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={busy}
                onClick={() => navigate(pages.slice(0, -1))}
              >
                {pages.length === 1 ? m.av_first_page({}, options) : m.av_previous_page({}, options)}
              </Button>
            )}
            {nextCursor && (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={busy}
                onClick={() => navigate([...pages, { cursor: nextCursor }])}
              >
                {m.studio_draft_point_next({}, options)}
              </Button>
            )}
            {pages.length > 1 && (
              <Button type="button" className="ui-control" variant="ghost" disabled={busy} onClick={() => navigate([])}>
                {m.av_first_page({}, options)}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
