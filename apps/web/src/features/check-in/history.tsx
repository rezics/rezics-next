import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@rezics/ui/shadcn/collapsible';
import { ChevronDown } from 'lucide-react';
import { personalRead } from '../../kernel/query';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { BrowserReader } from '../../session/observation';
import { readCheckInXpHistory, type CheckInScope } from './server';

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
  if (query.isPending) return <p role="status">{m.checkin_history_loading()}</p>;
  const data = query.isError ? null : query.data;
  if (data?.kind === 'denied') return <p role="status">{m.checkin_denied()}</p>;
  if (data?.kind !== 'ready')
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p role="status">{m.checkin_history_unavailable()}</p>
        <Button size="sm" type="button" variant="outline" onClick={() => void query.refetch()}>
          {m.checkin_retry()}
        </Button>
      </div>
    );
  if (data.rows.length === 0)
    return (
      <p aria-busy={query.isFetching || undefined} role="status">
        {m.checkin_history_empty()}
      </p>
    );

  const delta = new Intl.NumberFormat(getLocale(), { signDisplay: 'exceptZero' });
  return (
    <ol role="list" aria-busy={query.isFetching || undefined} className="divide-y">
      {data.rows.map((row, index) => (
        <li key={`${row.day}:${row.kind}:${index}`} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
          {data.rows[index - 1]?.day !== row.day && (
            <time dateTime={row.day} className="basis-full pt-2 text-xs font-medium text-muted-foreground">
              {m.checkin_day({ day: row.day })}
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
  );
}

export function CheckInXpHistory({
  scope,
  viewer,
  open,
  onToggle,
}: {
  scope: CheckInScope;
  viewer: HistoryViewer;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <Collapsible open={open} onOpenChange={onToggle} className="border-t">
      <CollapsibleTrigger
        render={<Button type="button" variant="ghost" className="min-h-11 w-full justify-between px-0" />}
      >
        {m.checkin_history()}
        <ChevronDown aria-hidden="true" className={open ? 'size-4 rotate-180' : 'size-4'} />
      </CollapsibleTrigger>
      <CollapsibleContent role="region" aria-label={m.checkin_history()} className="text-sm">
        {open && <HistoryRows scope={scope} viewer={viewer} />}
      </CollapsibleContent>
    </Collapsible>
  );
}
