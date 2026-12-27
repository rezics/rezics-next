import type { RefObject } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { ReceivedObservation, ReceivedReading } from './selection';
import { ReceivedAssignmentObservation } from './observation';

/** One inline reading surface: complete observation order on narrow screens, two columns when space permits. */
export function ReceivedAssignmentReader({
  id,
  membershipId,
  headingRef,
  label,
  itemCount,
  locale,
  reading,
  isCurrent,
  close,
  remove,
  replace,
  cancelReplacement,
}: {
  id: string;
  membershipId: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  itemCount: number;
  label: { id: string; name: string };
  locale: string;
  reading: ReceivedReading;
  isCurrent: () => boolean;
  close: () => void;
  remove: (item: ReceivedObservation) => void;
  replace: (item: ReceivedObservation) => void;
  cancelReplacement: () => void;
}) {
  const titleId = `${id}-title`;
  const comparison = reading.selected.length === 2;
  const hint = reading.replacement
    ? m.library_received_reading_replacing({ position: reading.replacement.position })
    : comparison
      ? itemCount > 2 && m.library_received_reading_limit()
      : itemCount > 1 && m.library_received_reading_choose_second();
  if (!isCurrent()) return null;
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      aria-describedby={hint ? membershipId : undefined}
      className="min-w-0 space-y-3 border-y py-3"
      data-received-assignment-reader=""
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || !isCurrent()) return;
        if (!event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <header className="flex min-w-0 items-center justify-between gap-3">
        <h2
          id={titleId}
          ref={headingRef}
          tabIndex={-1}
          className="min-w-0 rounded-sm text-lg font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
        >
          {comparison ? m.library_received_reading_comparison() : m.library_received_reading_open()}
          <span className="text-sm font-normal text-muted-foreground">
            {' '}
            · <bdi>{label.name}</bdi>
          </span>
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-control-sm"
          onClick={() => {
            if (isCurrent()) close();
          }}
          data-received-close=""
        >
          {m.library_received_reading_close()}
        </Button>
      </header>
      <div
        className={
          comparison
            ? 'grid min-w-0 grid-cols-1 gap-x-4 gap-y-2 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0'
            : 'min-w-0'
        }
      >
        {reading.selected.map((observation) => (
          <ReceivedAssignmentObservation
            key={observation.row.id}
            observation={observation}
            comparison={comparison}
            canSwap={itemCount > 2}
            locale={locale}
            isCurrent={isCurrent}
            remove={() => remove(observation)}
            replace={() => replace(observation)}
            replacing={reading.replacement === observation}
          />
        ))}
      </div>
      {hint && (
        <div className="flex flex-wrap items-center gap-2">
          <p id={membershipId} role="status" className="text-sm text-muted-foreground">
            {hint}
          </p>
          {reading.replacement && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm"
              onClick={() => {
                if (isCurrent()) cancelReplacement();
              }}
              data-received-cancel-replacement=""
            >
              {m.library_received_reading_cancel_replacement()}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
