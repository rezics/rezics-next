import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, useSyncExternalStore } from 'react';
import { formatEconomyAmount } from '../economy/amount';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation } from '../reader/lifetime/index';
import { readBenchmarkUsage, type BenchmarkUsagePage } from './api';
import { help, row } from './shared';

// One USD is 10^12 picoUSD. Keep at least cents and every significant sub-cent digit.
function usd(raw: string) {
  let amount = BigInt(raw);
  let scale = 12;
  while (scale > 2 && amount % 10n === 0n) {
    amount /= 10n;
    scale--;
  }
  return formatEconomyAmount(getLocale(), String(amount), scale);
}

export function BenchmarkUsage({ accountId }: { accountId: string }) {
  const owner = browserObservation(useQueryClient());
  const session = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  if (session.state !== 'signed-in' || session.observation.subject !== accountId) return null;
  return <SessionUsage key={session.observation.id} accountId={accountId} observationId={session.observation.id} />;
}

type Session = { accountId: string; observationId: number };

function SessionUsage(session: Session) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure
      className="open:basis-full"
      label={m.benchmark_usage_title()}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {open && <UsagePage {...session} />}
    </NativeDisclosure>
  );
}

function UsagePage({ accountId, observationId }: Session) {
  const [before, setBefore] = useState<string>();
  const region = useRef<HTMLDivElement>(null);
  const read = useQuery({
    queryKey: ['benchmarks', 'usage', accountId, observationId, before],
    queryFn: ({ signal }) => readBenchmarkUsage({ data: { accountId, ...(before ? { before } : {}) }, signal }),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  const page = !read.isError && read.data?.ok ? read.data.value : undefined;
  function move(boundary?: string) {
    region.current?.focus({ preventScroll: true });
    setBefore(boundary);
  }
  function reload() {
    region.current?.focus({ preventScroll: true });
    void read.refetch();
  }
  return (
    <div ref={region} tabIndex={-1} className="grid min-w-0 gap-3" aria-label={m.benchmark_usage_title()} role="region">
      <div className={row + ' justify-between'}>
        <p>{m.benchmark_usage_sponsor()}</p>
        <div className={row}>
          {before && (
            <Button type="button" size="sm" variant="outline" onClick={() => move()}>
              {m.benchmark_usage_latest()}
            </Button>
          )}
          {page?.nextBefore && (
            <Button type="button" size="sm" variant="outline" onClick={() => move(page.nextBefore)}>
              {m.benchmark_usage_older()}
            </Button>
          )}
          {page && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={read.isFetching}
              onClick={reload}
            >
              {m.economy_refresh()}
            </Button>
          )}
        </div>
      </div>
      {read.isPending ? (
        <p role="status">{m.candidate_loading()}</p>
      ) : !page ? (
        <div className={row}>
          <p role="alert">
            {read.data && !read.data.ok && read.data.reason === 'denied'
              ? m.benchmark_denied()
              : m.benchmark_usage_error()}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={read.isFetching}
            onClick={reload}
          >
            {m.knowledge_retry()}
          </Button>
        </div>
      ) : page.days.length ? (
        <>
          <p className={help}>{m.benchmark_usage_scope()}</p>
          <UsageDays key={before ?? ''} days={page.days} />
        </>
      ) : (
        <p className={help}>{m.benchmark_usage_empty()}</p>
      )}
    </div>
  );
}

function UsageDays({ days }: Pick<BenchmarkUsagePage, 'days'>) {
  const locale = getLocale();
  const count = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return (
    <ul
      className="max-h-[min(32rem,60dvh)] min-w-0 divide-y overflow-auto overscroll-contain border-y pe-2 tabular-nums"
      tabIndex={0}
      aria-label={m.benchmark_usage_title()}
    >
      {days.map((day) => (
        <li
          key={day.day}
          className="grid min-w-0 gap-x-4 gap-y-2 py-3 wrap-anywhere @3xl:grid-cols-[minmax(0,1fr)_minmax(0,4fr)]"
        >
          <time dateTime={day.day} className="font-semibold">
            {date.format(new Date(day.day))}
          </time>
          <div className="grid min-w-0 gap-2">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 @3xl:grid-cols-4">
              {[
                [m.benchmark_usage_calls(), count.format(BigInt(day.calls))],
                [m.benchmark_usage_confirmed(), usd(day.costPicoUsd)],
                [m.benchmark_input_tokens(), count.format(BigInt(day.inputTokens))],
                [m.benchmark_output_tokens(), count.format(BigInt(day.outputTokens))],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {BigInt(day.held) > 0n && (
              <p>{m.benchmark_usage_review({ count: count.format(BigInt(day.held)), amount: usd(day.heldPicoUsd) })}</p>
            )}
            {BigInt(day.released) > 0n && (
              <p className={help}>{m.benchmark_usage_released({ count: count.format(BigInt(day.released)) })}</p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
