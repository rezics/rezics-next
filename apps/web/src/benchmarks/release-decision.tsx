import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { DecisionEntry } from './decision-entry';
import {
  benchmarkReportMismatches,
  type BenchmarkObservation,
  type BenchmarkReport,
  type BenchmarkReportComparison,
} from '@rezics/document/benchmark-reports';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { CopyBenchmarkLink } from './evidence-controls';
import { openBenchmark, restoreBenchmarkLink, returnedChoices } from './navigation';
import { Attribution, difference, Method, mismatchNames } from './report-facts';
import { Score, reportAddress, type reportIdentity } from './report-score';
import { help, href, link, row, Select } from './shared';

type Evidence = {
  reports: BenchmarkReport[];
  identity: ReturnType<typeof reportIdentity>;
};
type Pair = [string, string];

function releases(reports: BenchmarkReport[]) {
  return [...new Set(reports.flatMap((report) => report.results.map((r) => r.releaseId)))];
}

function address(reports: BenchmarkReport[], pair?: Pair) {
  return href({
    view: 'reports',
    id: reports[0]!.id,
    ...(reports[1] ? { against: reports[1].id } : {}),
    ...(pair ? { releaseA: pair[0], releaseB: pair[1] } : {}),
  });
}

export function ReleasePicker({
  reports,
  identity,
  initial,
  current,
}: Evidence & { initial?: string | undefined; current?: Pair }) {
  const ids = releases(reports);
  const [left, setLeft] = useState(current?.[0] ?? initial ?? ids[0]!);
  const [right, setRight] = useState(current?.[1] ?? ids.find((id) => id !== left));
  if (ids.length < 2) return null;
  const options = Object.fromEntries(ids.map((id) => [id, identity.name(id)]));
  function swap() {
    setLeft(right!);
    setRight(left);
  }
  const label = current ? m.benchmark_release_change() : m.benchmark_release_compare();
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="ui-control-sm h-auto max-w-full justify-self-start whitespace-normal"
          />
        }
      >
        {label}
      </DialogTrigger>
      <DialogContent className="@container gap-3 sm:max-w-3xl">
        <DialogTitle>{label}</DialogTitle>

        <div className="grid min-w-0 items-end gap-3 py-2 @2xl:grid-cols-[1fr_1fr_auto]">
          <Select
            wrap
            label={'A · ' + m.conversation_release()}
            options={options}
            value={left}
            onValueChange={(id) => (id === right ? swap() : setLeft(id))}
          />
          <Select
            wrap
            label={'B · ' + m.conversation_release()}
            options={options}
            value={right}
            onValueChange={(id) => (id === left ? swap() : setRight(id))}
          />
          <div className={row}>
            <Button variant="outline" className="ui-control" onClick={swap}>
              {m.subject_compare_swap()}
            </Button>
            {right && (left !== current?.[0] || right !== current?.[1]) && (
              <a className={buttonVariants({ className: 'ui-control' })} href={address(reports, [left, right])}>
                {m.benchmark_release_compare()}
              </a>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Gap({ a, b, report }: { a: BenchmarkObservation; b: BenchmarkObservation; report: BenchmarkReport }) {
  const delta = b.score - a.score;
  const better = report.lowerIsBetter ? delta < 0 : delta > 0;
  return (
    <div className="grid min-w-0 gap-1">
      <p>
        B − A {difference(delta, report.unit)} ·{' '}
        {delta === 0 ? m.benchmark_tie() : m.benchmark_release_better({ side: better ? 'B' : 'A' })}
      </p>
      {(a.samples === undefined || b.samples === undefined || a.samples !== b.samples) && (
        <p className={help}>{m.benchmark_release_samples()}</p>
      )}
    </div>
  );
}

export function releaseFindings(
  reports: BenchmarkReport[],
  comparison: BenchmarkReportComparison | undefined,
  pair: Pair,
) {
  const first = reports[0]!;
  const mismatches = comparison?.mismatches ?? benchmarkReportMismatches(first, first);
  const rows = reports.map((report) => ({
    report,
    a: report.results.find((r) => r.releaseId === pair[0]),
    b: report.results.find((r) => r.releaseId === pair[1]),
  }));
  // Keep the custodian's source judgment and never mix a partial row into a complete one.
  const shared =
    comparison?.sameSource &&
    comparison.rows.filter((entry) => pair.includes(entry.releaseId) && entry.first !== null && entry.second !== null);
  const conflict = shared && shared.some((entry) => entry.repeated === 'conflict');
  const comparable = !mismatches.length && !conflict;
  const split = !rows.some(({ a, b }) => a && b);
  const signs = rows.map(({ a, b }) => (a && b ? Math.sign(b.score - a.score) : 0));
  const reversed = comparable && signs.includes(1) && signs.includes(-1);
  return { mismatches, rows, shared, conflict, comparable, split, reversed };
}

export function ReleaseDecision({
  reports,
  identity,
  pair,
  accountId,
  comparison,
}: Evidence & {
  pair: Pair;
  accountId: string | null;
  comparison: BenchmarkReportComparison | undefined;
}) {
  const router = useRouter();
  const returned = returnedChoices(router, accountId, 'benchmark-comparison');
  const first = reports[0]!;
  const ids = releases(reports);
  const valid = pair[0] !== pair[1] && pair.every((id) => ids.includes(id));
  const { mismatches, rows, shared, conflict, comparable, split, reversed } = releaseFindings(
    reports,
    comparison,
    pair,
  );
  const side = (index: number) => (index === 0 ? 'A' : 'B');
  return (
    <>
      <div className={row + ' justify-between'}>
        <PageHeading>{m.benchmark_release_compare()}</PageHeading>
        {valid && reports.every((report) => report.visibility === 'public') && (
          <CopyBenchmarkLink address={address(reports, pair)} label={m.benchmark_release_copy()} />
        )}
      </div>
      <div className={row}>
        <a className={link + ' underline'} href={address(reports)}>
          {m.benchmark_all_releases()}
        </a>
        <ReleasePicker reports={reports} identity={identity} {...(valid ? { current: pair } : {})} />
      </div>
      {!valid ? (
        <p role="status">{m.benchmark_release_missing()}</p>
      ) : (
        <>
          <DecisionEntry accountId={accountId} reports={reports} comparison={comparison} pair={pair} />
          {mismatches.length ? (
            <p>
              {m.benchmark_incompatible()} <strong>{mismatchNames(mismatches)}</strong>
            </p>
          ) : (
            <Method report={first} identity={identity} />
          )}
          {reversed && <p className="font-medium">{m.benchmark_release_reversed()}</p>}
          {shared && (
            <p className={help}>
              {m.benchmark_same_source()}{' '}
              {conflict
                ? m.benchmark_conflicting()
                : shared.some((r) => !r.repeated) && m.benchmark_report_unresolved()}
            </p>
          )}
          {comparable && split && (
            <div className="grid gap-1">
              <p className={help}>{m.benchmark_release_split()}</p>
              <Gap a={rows[0]!.a ?? rows[1]!.a!} b={rows[0]!.b ?? rows[1]!.b!} report={first} />
            </div>
          )}
          <div className="divide-y border-y">
            {rows.map(({ report, a, b }, index) => (
              <section key={report.id} className="grid min-w-0 content-start gap-2 py-3">
                <h2 className="text-base font-semibold">
                  <a
                    className={link + ' underline'}
                    href={reportAddress(report.id)}
                    data-history-return-key={'source-' + report.id}
                    onClick={(event) => openBenchmark(router, event, accountId)}
                    ref={(node) => restoreBenchmarkLink(router, accountId, returned, node)}
                  >
                    {m.benchmark_report()} {index + 1} · <bdi>{report.publisher}</bdi>
                  </a>
                </h2>
                {!!mismatches.length && <Method report={report} identity={identity} />}
                <div className="grid min-w-0 grid-cols-2 items-start gap-x-3 gap-y-1 @2xl:grid-cols-3">
                  {pair.map((id, i) => (
                    <div key={id} className="row-span-2 grid min-w-0 grid-rows-subgrid self-stretch">
                      <div className="flex min-w-0 items-baseline gap-1">
                        <span className="shrink-0 font-semibold">{side(i)} ·</span>
                        <div className="min-w-0 @max-2xl:[&>span]:ms-0 @max-2xl:[&>span]:flex">
                          {identity.subject(id, true)}
                        </div>
                      </div>
                      <Score
                        report={report}
                        result={i === 0 ? a : b}
                        identity={identity}
                        side={side(i)}
                        onClick={(event) => openBenchmark(router, event, accountId)}
                        restore={(node) => restoreBenchmarkLink(router, accountId, returned, node)}
                      />
                    </div>
                  ))}
                  {comparable && a && b && (
                    <div className="col-span-full @2xl:col-span-1 @2xl:row-span-2 @2xl:self-center">
                      <Gap a={a} b={b} report={report} />
                    </div>
                  )}
                </div>
                <Attribution report={report} publisherInHeading />
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
