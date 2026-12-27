import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useQueries } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading } from '../shell/page-heading';
import { useSubjectLabels } from '../subject/public-labels';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { originName } from './evidence-controls';
import { readBenchmarks } from './api';
import { capacity, evidenceStamp, useDecisionStore, type Requirement, type Sheet } from './decision-store';
import { openBenchmark, restoreBenchmarkLink, returnedChoices } from './navigation';
import { releaseFindings } from './release-decision';
import { Attribution, Method, mismatchNames } from './report-facts';
import { reportIdentity, Score } from './report-score';
import { help, href, link, Multiline, row, Text } from './shared';

async function checkRequirement(accountId: string | null, item: Requirement, pair: Sheet['pair'], signal: AbortSignal) {
  const { id, against } = item;
  const result = await readBenchmarks({
    data: { accountId, query: { view: 'reports', id, ...(against ? { against } : {}) } },
    signal,
  });
  if (!result.ok) throw new Error();
  const { reports, comparison } = result.value;
  if (!reports?.length || reports.some((report) => report.visibility !== 'public')) throw new Error();
  return { reports, comparison, stamp: await evidenceStamp(reports, comparison, pair) };
}
type Evidence = Awaited<ReturnType<typeof checkRequirement>>;

function RequirementFacts({
  evidence,
  item,
  pair,
  identity,
  accountId,
  change,
}: {
  evidence: Evidence;
  item: Requirement;
  pair: Sheet['pair'];
  identity: ReturnType<typeof reportIdentity>;
  accountId: string | null;
  change: (next: Requirement) => void;
}) {
  const router = useRouter();
  const returned = returnedChoices(router, accountId, 'benchmark-comparison');
  const { reports, comparison, stamp } = evidence;
  const { rows, comparable, shared, conflict, mismatches, reversed, split } = releaseFindings(
    reports,
    comparison,
    pair,
  );
  const first = reports[0]!;
  const changed = stamp !== item.stamp;
  const unresolved = shared && shared.some((entry) => !entry.repeated);
  const eligible = !changed && comparable && !unresolved;
  const complete = rows.some((r) => r.a) && rows.some((r) => r.b);
  const operator = first.lowerIsBetter ? '≤' : '≥';
  const target = eligible ? item.target : null;
  return (
    <>
      {changed && (
        <div className={row}>
          <p role="status">{m.benchmark_sheet_changed()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => change({ ...item, stamp, target: null })}
          >
            {m.benchmark_sheet_accept()}
          </Button>
        </div>
      )}
      {mismatches.length > 0 && (
        <p>
          {m.benchmark_report_mismatch()} · <strong>{mismatchNames(mismatches)}</strong>
        </p>
      )}
      {shared && (
        <p className={help}>
          {m.benchmark_same_source()}{' '}
          {conflict ? m.benchmark_conflicting() : unresolved && m.benchmark_report_unresolved()}
        </p>
      )}
      {reversed && <p className="font-medium">{m.benchmark_release_reversed()}</p>}
      {complete && comparable && split && <p className={help}>{m.benchmark_release_split()}</p>}
      <div className="grid min-w-0 items-end gap-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(9rem,25%)]">
        <Method report={first} identity={identity} />
        {eligible && (
          <Text
            type="number"
            step="any"
            autoComplete="off"
            label={m.benchmark_sheet_target() + ' (' + first.unit + ') ' + operator}
            value={item.target ?? ''}
            onChange={(event) =>
              change({ ...item, target: event.target.value === '' ? null : event.target.valueAsNumber })
            }
          />
        )}
      </div>
      {rows.map(({ report, a, b }, index) => (
        <div
          key={report.id}
          className="grid min-w-0 grid-cols-2 items-start gap-x-4 gap-y-1 @2xl:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]"
        >
          {index > 0 && mismatches.length > 0 && (
            <div className="col-span-full">
              <Method report={report} identity={identity} />
            </div>
          )}
          <div className="col-span-full flex min-w-0 flex-wrap items-center gap-x-3 @2xl:col-span-1 @2xl:content-start">
            <a
              className={link + ' justify-self-start underline'}
              href={href({ view: 'reports', id: report.id })}
              data-history-return-key={'source-' + report.id}
              onClick={(event) => openBenchmark(router, event, accountId)}
              ref={(node) => restoreBenchmarkLink(router, accountId, returned, node)}
            >
              <bdi>{report.publisher}</bdi>
            </a>
            <NativeDisclosure label={originName(report.origin) + ' · ' + m.candidate_source()}>
              <Attribution report={report} publisherInHeading />
            </NativeDisclosure>
          </div>
          {[a, b].map((result, i) => {
            const side = i === 0 ? 'A' : 'B';
            const meets =
              target !== null && result && (report.lowerIsBetter ? result.score <= target : result.score >= target);
            return (
              <div className="grid min-w-0 content-start gap-1" key={side}>
                <span className="text-sm font-medium">
                  {side} · <bdi>{identity.name(pair[i]!)}</bdi>
                </span>
                <Score
                  result={result}
                  report={report}
                  identity={identity}
                  side={side}
                  onClick={(event) => openBenchmark(router, event, accountId)}
                  restore={(node) => restoreBenchmarkLink(router, accountId, returned, node)}
                />
                {target !== null && result && (
                  <span className={meets ? 'text-sm font-semibold' : 'text-sm'}>
                    {meets ? m.benchmark_sheet_met() : m.benchmark_sheet_missed()}
                  </span>
                )}
              </div>
            );
          })}
          {a && b && (a.samples === undefined || b.samples === undefined || a.samples !== b.samples) && (
            <p className={help + ' col-span-full'}>{m.benchmark_release_samples()}</p>
          )}
        </div>
      ))}
      {complete && (
        <a
          className={link + ' justify-self-start underline'}
          href={href({
            view: 'reports',
            id: item.id,
            ...(item.against ? { against: item.against } : {}),
            releaseA: pair[0],
            releaseB: pair[1],
          })}
        >
          {m.benchmark_release_compare()}
        </a>
      )}
    </>
  );
}

function SheetEditor({
  accountId,
  saved,
  save,
  error,
}: {
  accountId: string | null;
  saved: Sheet;
  save: (next: Sheet) => boolean;
  error: string;
}) {
  const [draft, setDraft] = useState<Sheet>();
  const [confirmed, setConfirmed] = useState(false);
  const sheet = draft ?? saved;
  const { pair, rows } = sheet;
  useAuthoringDeparture(!!draft, false, 'decision-sheet');
  const checks = useQueries({
    queries: rows.map((item) => ({
      queryKey: ['benchmarks', 'sheet', getLocale(), accountId, pair, item.id, item.against],
      queryFn: ({ signal }: { signal: AbortSignal }) => checkRequirement(accountId, item, pair, signal),
      gcTime: 0,
      retry: false,
    })),
  });
  const ids = [
    ...new Set([
      ...pair,
      ...checks.flatMap((check) => (check.isSuccess ? check.data.reports.map((r) => r.subjectId) : [])),
    ]),
  ];
  const identity = reportIdentity(ids, useSubjectLabels(ids));
  return (
    <form
      className="grid min-w-0 gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft && save(draft)) {
          setDraft(undefined);
          setConfirmed(true);
        }
      }}
    >
      <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-1 @2xl:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
        <div className={row + ' col-span-full justify-between @2xl:col-span-1 @2xl:justify-start'}>
          <span className="font-semibold">
            {m.benchmark_sheet_rows()} · {rows.length}/{capacity}
          </span>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={checks.some((check) => check.isFetching)}
            onClick={() => checks.forEach((check) => void check.refetch())}
          >
            {m.managed_refresh()}
          </Button>
        </div>
        {pair.map((id, i) => (
          <div key={id} className="grid min-w-0 content-start">
            <div className="font-semibold @max-2xl:[&>span]:ms-0 @max-2xl:[&>span]:flex">
              {i === 0 ? 'A' : 'B'} · {identity.subject(id, true)}
            </div>
            <a className={link + ' justify-self-start underline'} href={href({ view: 'reports', releaseId: id })}>
              {m.benchmark_report_release_reports()}
            </a>
          </div>
        ))}
      </div>
      <ol className="grid min-w-0 divide-y border-y">
        {rows.map((item, index) => {
          const check = checks[index]!;
          return (
            <li key={item.id} className="grid min-w-0 gap-2 py-3">
              <div className={row + ' justify-between'}>
                <h2 className="text-sm font-medium text-muted-foreground">
                  {m.benchmark_sheet_row({ n: String(index + 1) })}
                </h2>
                {rows.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ui-control-sm"
                    onClick={() => setDraft({ ...sheet, rows: rows.filter((r) => r !== item) })}
                  >
                    {m.condition_remove()}
                  </Button>
                )}
              </div>
              {check.isPending ? (
                <p role="status">{m.candidate_loading()}</p>
              ) : check.isError ? (
                <div className={row}>
                  <p role="alert">{m.benchmark_sheet_missing()}</p>
                  {[item.id, item.against].map(
                    (id) => id && <ResourceIdentifier key={id} value={id} label={m.benchmark_report()} />,
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    disabled={check.isFetching}
                    onClick={() => void check.refetch()}
                  >
                    {m.knowledge_retry()}
                  </Button>
                </div>
              ) : (
                <RequirementFacts
                  accountId={accountId}
                  pair={pair}
                  identity={identity}
                  evidence={check.data}
                  item={item}
                  change={(next) => setDraft({ ...sheet, rows: rows.map((r) => (r === item ? next : r)) })}
                />
              )}
            </li>
          );
        })}
      </ol>
      <Multiline
        label={m.benchmark_sheet_note()}
        rows={3}
        maxLength={1200}
        autoComplete="off"
        value={sheet.note}
        onChange={(event) => setDraft({ ...sheet, note: event.target.value })}
      />
      <div className={row}>
        <Button type="submit" className="ui-control" disabled={!draft}>
          {m.benchmark_sheet_save()}
        </Button>
        {draft && (
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => {
              setDraft(undefined);
              setConfirmed(false);
            }}
          >
            {m.action_cancel()}
          </Button>
        )}
        {error ? <p role="alert">{error}</p> : confirmed && !draft && <p role="status">{m.benchmark_saved()}</p>}
      </div>
    </form>
  );
}

export function DecisionSheet({ accountId }: { accountId: string | null }) {
  const { state, error, save, load } = useDecisionStore(accountId);
  const sheet = state?.sheet;
  return (
    <>
      <PageHeading>{m.benchmark_sheet()}</PageHeading>
      <p className={help}>{m.benchmark_sheet_local()}</p>
      {sheet ? (
        <SheetEditor saved={sheet} save={save} error={error} accountId={accountId} />
      ) : state?.invalid ? (
        <p role="alert">{m.benchmark_sheet_invalid()}</p>
      ) : (
        state && <p>{m.benchmark_sheet_empty()}</p>
      )}
      {!sheet && error && (
        <div className={row}>
          <p role="alert">{error}</p>
          <Button onClick={load}>{m.knowledge_retry()}</Button>
        </div>
      )}
      {sheet && sheet.rows.length < capacity && (
        <div className={row}>
          <a className={link + ' underline'} href={href({ view: 'reports' })}>
            {m.benchmark_reports()}
          </a>
          <span className={help}>{m.benchmark_sheet_more()}</span>
        </div>
      )}
      {(sheet || state?.invalid) && (
        <NativeDisclosure label={m.benchmark_sheet_clear()}>
          <div className={row}>
            <p>{m.benchmark_sheet_confirm()}</p>
            <Button className="ui-control" variant="destructive" onClick={() => save(null)}>
              {m.benchmark_sheet_clear()}
            </Button>
          </div>
        </NativeDisclosure>
      )}
    </>
  );
}
