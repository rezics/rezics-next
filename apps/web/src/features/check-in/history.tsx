import { useQuery } from '@tanstack/react-query';
import type { Ref } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@rezics/ui/shadcn/collapsible';
import { ArrowUp, ChevronDown } from 'lucide-react';
import { personalRead } from '../../kernel/query';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { BrowserReader } from '../../reader/lifetime/index';
import { readCheckInXpHistory, type CheckInScope } from './server';

export function creditDay(day: string) {
  const date = new Date(day + 'T00:00:00Z');
  return m.checkin_day({
    day: new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(date),
  });
}

type HistoryViewer = { observation: BrowserReader; current: () => boolean };

export function checkInXpHistoryKey({ observation }: HistoryViewer, scope: CheckInScope) {
  return ['check-in-xp-history', observation.subject, observation.id, scope] as const;
}

function HistoryRows({ scope, viewer }: { scope: CheckInScope; viewer: HistoryViewer }) {
  const query = useQuery({
    ...personalRead,
    queryKey: checkInXpHistoryKey(viewer, scope),
    queryFn: ({ signal }) => readCheckInXpHistory({ data: { scope, subject: viewer.observation.subject }, signal }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  if (!viewer.current()) return null;
  if (query.isPending || query.isFetching) return <p role="status">{m.checkin_history_loading()}</p>;
  const data = query.isError ? null : query.data;
  if (data?.kind === 'denied') return <p role="status">{m.rwchecklogs_history_denied()}</p>;
  if (data?.kind !== 'ready')
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="status">{m.checkin_history_unavailable()}</p>
        <Button
          size="sm"
          type="button"
          variant="outline"
          className="ui-control-sm"
          onClick={(event) => {
            if (!viewer.current()) return;
            event.currentTarget.closest<HTMLElement>('[role="region"]')?.focus({ preventScroll: true });
            void query.refetch();
          }}
        >
          {m.checkin_retry()}
        </Button>
      </div>
    );
  if (data.rows.length === 0) return <p role="status">{m.checkin_history_empty()}</p>;

  const delta = new Intl.NumberFormat(getLocale(), { signDisplay: 'exceptZero' });
  return (
    <>
      <p className="text-sm text-muted-foreground">{m.checkin_history_scope()}</p>
      <ol role="list" className="divide-y">
        {data.rows.map((row, index) => (
          <li key={`${row.day}:${row.kind}:${index}`} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
            {data.rows[index - 1]?.day !== row.day && (
              <time dateTime={row.day} className="basis-full pt-2 text-xs font-medium text-muted-foreground">
                {creditDay(row.day)}
              </time>
            )}
            <div className="min-w-0">
              <p className="font-medium">
                {row.kind === 'award' ? m.checkin_history_award() : m.checkin_history_correction()}
              </p>
              {row.kind === 'correction' && (
                <p className="text-muted-foreground">
                  {row.reason === 'source_withdrawn'
                    ? m.checkin_history_source_withdrawn()
                    : m.checkin_history_eligibility_corrected()}
                </p>
              )}
            </div>
            <p className="font-medium tabular-nums">{m.checkin_history_delta({ xp: delta.format(row.xpDelta) })}</p>
          </li>
        ))}
      </ol>
    </>
  );
}

export function CheckInXpHistory({
  scope,
  title,
  heading,
  triggerRef,
  viewer,
  open,
  refreshing,
  onOpenChange,
  onReturn,
}: {
  scope: CheckInScope;
  title: string;
  heading: string;
  triggerRef: Ref<HTMLButtonElement>;
  viewer: HistoryViewer;
  open: boolean;
  refreshing: boolean;
  onOpenChange: (open: boolean) => void;
  onReturn: () => void;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="border-t">
      <CollapsibleTrigger
        aria-describedby={heading}
        render={
          <Button
            ref={triggerRef}
            type="button"
            variant="ghost"
            className="ui-control w-full justify-between px-0 text-start"
          />
        }
      >
        {m.checkin_history()}
        <ChevronDown aria-hidden="true" className={open ? 'size-4 rotate-180' : 'size-4'} />
      </CollapsibleTrigger>
      <CollapsibleContent
        role="region"
        aria-label={m.checkin_history()}
        aria-describedby={heading}
        tabIndex={-1}
        className="min-w-0 space-y-2 text-sm"
      >
        {open && (
          <>
            {refreshing ? (
              <p role="status">{m.checkin_history_loading()}</p>
            ) : (
              <HistoryRows scope={scope} viewer={viewer} />
            )}
            <Button
              type="button"
              variant="link"
              className="ui-control justify-start px-0 text-start"
              onClick={onReturn}
            >
              <ArrowUp aria-hidden="true" />
              {m.rwchecklogs_return({ name: title })}
            </Button>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
