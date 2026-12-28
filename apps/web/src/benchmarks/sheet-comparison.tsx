import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQueries } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { useSubjectLabels } from '../subject/public-labels';
import { evidenceStamp, pairKey, type Requirement, type Sheet } from './decision-data';
import type { DecisionStore } from './decision-store';
import { originName } from './evidence-controls';
import { Attribution, Method, mismatchNames } from './report-facts';
import { reportIdentity, Score } from './report-score';
import { checkRequirement, requirementFacts, type Evidence } from './requirement';
import { help, row, Select } from './shared';

const reportGrid = 'grid min-w-0 gap-1 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]';
const columns = 'grid min-w-0 grid-cols-3 items-start gap-2 text-sm';

function scope(item: Requirement) {
  return item.id + '/' + (item.against ?? '');
}

// Match the complete ordered selection, even when the same report occurs alone on the other sheet.
function align(first: Sheet, second: Sheet) {
  const items = new Map<string, Requirement>();
  for (const item of [...first.rows, ...second.rows]) items.set(scope(item), item);
  return [...items].map(([key, item]) => ({
    key,
    item,
    left: first.rows.find((candidate) => scope(candidate) === key),
    right: second.rows.find((candidate) => scope(candidate) === key),
  }));
}

type Aligned = ReturnType<typeof align>[number];
type Facts = ReturnType<typeof requirementFacts>;

function target(facts: Facts) {
  if (!facts.eligible) return m.benchmark_record_withheld();
  if (facts.target === null) return m.benchmark_record_no_target();
  return [
    m.benchmark_sheet_target(),
    facts.operator,
    facts.target.toLocaleString(getLocale(), { maximumSignificantDigits: 17 }),
    facts.first.unit,
  ].join(' ');
}

function warning(facts?: Facts) {
  if (!facts) return '';
  return [
    facts.changed && m.benchmark_record_changed(),
    facts.conflict ? m.benchmark_conflicting() : facts.unresolved && m.benchmark_report_unresolved(),
    facts.reversed && m.benchmark_release_reversed(),
    facts.complete && facts.comparable && facts.split && m.benchmark_release_split(),
  ]
    .filter(Boolean)
    .join(' ');
}

function EvidenceRow({
  entry,
  evidence,
  first,
  second,
  identity,
  reportIds,
}: {
  entry: Aligned;
  reportIds: string[];
  evidence: Evidence & { secondStamp: string };
  first: Sheet;
  second: Sheet;
  identity: ReturnType<typeof reportIdentity>;
}) {
  const left = entry.left && requirementFacts(evidence, entry.left, first.pair);
  const right = entry.right && requirementFacts({ ...evidence, stamp: evidence.secondStamp }, entry.right, second.pair);
  const sides = [left, right];
  const warnings = sides.map(warning);
  const basis = left ?? right!;
  const { mismatches, shared, rows } = basis;
  // There is no single target for A when the two saved decisions disagree.
  const commonTarget = left && right && left.target !== null && left.target === right.target ? left : undefined;
  const ids = [...first.pair, second.pair[1]];
  return (
    <>
      <Method report={basis.first} identity={identity} />
      {mismatches.length > 0 && (
        <p>
          {m.benchmark_report_mismatch()} · <strong>{mismatchNames(mismatches)}</strong>
        </p>
      )}
      {shared && <p className={help}>{m.benchmark_same_source()}</p>}
      {warnings.map(
        (message, i) =>
          message &&
          !(i === 1 && message === warnings[0]) && (
            <p className="text-sm font-medium" key={i}>
              {warnings[0] === warnings[1] ? 'B1 / B2' : 'B' + (i + 1)} · {message}
            </p>
          ),
      )}
      {rows.map(({ report, a }, index) => {
        const results = [a, left?.rows[index]?.b, right?.rows[index]?.b];
        const samples = results.flatMap((result) => (result ? [result.samples] : []));
        return (
          <div key={report.id} className={reportGrid}>
            {index > 0 && mismatches.length > 0 && (
              <div className="col-span-full">
                <Method report={report} identity={identity} />
              </div>
            )}
            <div className="grid min-w-0 content-start gap-1">
              <div className={row}>
                <strong className="text-sm">
                  <bdi>{report.publisher}</bdi>
                </strong>
                <ResourceIdentifier value={report.id} label={m.benchmark_report()} peers={reportIds} />
              </div>
              <NativeDisclosure label={originName(report.origin) + ' · ' + m.candidate_source()}>
                <Attribution report={report} publisherInHeading />
              </NativeDisclosure>
            </div>
            <div className={columns}>
              {results.map((result, i) => {
                const facts = i === 0 ? commonTarget : sides[i - 1];
                const code = i === 0 ? 'A' : 'B' + i;
                const outcome = result && facts?.judgment(result.score);
                return (
                  <div className="grid min-w-0 gap-1" key={code}>
                    <span className="font-medium">
                      {code}{' '}
                      <bdi className="text-xs font-normal text-muted-foreground">{shortenIdentifier(ids[i]!, ids)}</bdi>
                    </span>
                    {i > 0 && !facts ? (
                      <span className={help}>{m.benchmark_diff_absent()}</span>
                    ) : (
                      <>
                        <Score report={report} result={result} identity={identity} selected />
                        {facts && <span className={help}>{target(facts)}</span>}
                        {outcome && <span className={outcome.meets ? 'font-semibold' : ''}>{outcome.label}</span>}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            {samples.length > 1 && (samples.includes(undefined) || new Set(samples).size > 1) && (
              <p className={help + ' col-span-full'}>{m.benchmark_release_samples()}</p>
            )}
          </div>
        );
      })}
    </>
  );
}

function Review({ accountId, first, second }: { accountId: string | null; first: Sheet; second: Sheet }) {
  const entries = align(first, second);
  const reportIds = entries.flatMap(({ item }) => (item.against ? [item.id, item.against] : [item.id]));
  const checks = useQueries({
    queries: entries.map(({ key, item, left, right }) => ({
      queryKey: [
        'benchmarks',
        'sheet-comparison',
        getLocale(),
        accountId,
        first.pair,
        second.pair,
        key,
        !!left,
        !!right,
      ],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        // Both fingerprints must refer to the same read, even if a publisher changes a score.
        const evidence = await checkRequirement(accountId, item, left ? first.pair : second.pair, signal);
        const secondStamp =
          left && right ? await evidenceStamp(evidence.reports, evidence.comparison, second.pair) : evidence.stamp;
        return { ...evidence, secondStamp };
      },
      gcTime: 0,
      retry: false,
      refetchOnMount: 'always' as const,
    })),
  });
  const ids = [
    ...new Set([
      ...first.pair,
      second.pair[1],
      ...checks.flatMap((check) =>
        check.isSuccess && check.fetchStatus === 'idle' ? check.data.reports.map((r) => r.subjectId) : [],
      ),
    ]),
  ];
  const labels = useSubjectLabels(ids);
  const identity = reportIdentity(ids, labels);
  return (
    <>
      <div className={reportGrid}>
        <p className="hidden text-sm font-medium @2xl:block">{m.benchmark_report_scores()}</p>
        <div className={columns}>
          {[first.pair[0], first.pair[1], second.pair[1]].map((id, i) => (
            <div key={id} className="min-w-0">
              <div className="font-semibold">
                {i === 0
                  ? 'A · ' + m.benchmark_diff_baseline()
                  : 'B' + i + ' · ' + ([first, second][i - 1]!.title || m.benchmark_sheet())}
              </div>
              <bdi className="block">{labels.get(id) === id ? null : labels.get(id)}</bdi>
              <ResourceIdentifier value={id} label={m.conversation_release()} peers={ids} />
            </div>
          ))}
        </div>
      </div>
      <ol className="grid min-w-0 divide-y border-y">
        {entries.map((entry, i) => {
          const check = checks[i]!;
          const left = entry.left && m.benchmark_sheet_row({ n: String(first.rows.indexOf(entry.left) + 1) });
          const right = entry.right && m.benchmark_sheet_row({ n: String(second.rows.indexOf(entry.right) + 1) });
          return (
            <li key={entry.key} className="grid min-w-0 gap-2 py-3">
              <h2 className="text-sm font-medium text-muted-foreground">
                {left === right ? left : [left && 'B1 · ' + left, right && 'B2 · ' + right].filter(Boolean).join(' / ')}
              </h2>
              {check.isFetching ? (
                <p role="status">{m.candidate_loading()}</p>
              ) : !check.isSuccess || check.fetchStatus !== 'idle' ? (
                <div className={row}>
                  <p role="alert">{m.benchmark_sheet_missing()}</p>
                  {[entry.item.id, entry.item.against].map(
                    (id) =>
                      id && <ResourceIdentifier key={id} label={m.benchmark_report()} value={id} peers={reportIds} />,
                  )}
                  <Button variant="outline" className="ui-control" onClick={() => void check.refetch()}>
                    {m.knowledge_retry()}
                  </Button>
                </div>
              ) : (
                <EvidenceRow
                  reportIds={reportIds}
                  entry={entry}
                  evidence={check.data}
                  first={first}
                  second={second}
                  identity={identity}
                />
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

export function SheetComparison({
  accountId,
  store,
  close,
}: {
  accountId: string | null;
  store: DecisionStore;
  close: () => void;
}) {
  const first = store.sheets[0]!;
  const alternatives = store.sheets.slice(1).filter((item) => item.pair[0] === first.pair[0]);
  const [selected, setSelected] = useState(() => pairKey(alternatives[0]!.pair));
  const second = alternatives.find((item) => pairKey(item.pair) === selected)!;
  const peers = store.sheets.flatMap((item) => item.pair);
  const [stale, setStale] = useState(() => !store.current());
  const [visit, setVisit] = useState(0);
  useEffect(() => {
    const changed = () => {
      if (!store.current()) setStale(true);
    };
    changed();
    window.addEventListener('storage', changed);
    window.addEventListener('focus', changed);
    return () => {
      window.removeEventListener('storage', changed);
      window.removeEventListener('focus', changed);
    };
  }, [store]);
  const back = (
    <Button className="ui-control" variant="outline" onClick={close}>
      {m.benchmark_diff_back()}
    </Button>
  );
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-end gap-3">
        <div className={row}>
          {back}
          {!stale && (
            <Button className="ui-control" variant="outline" onClick={() => setVisit((value) => value + 1)}>
              {m.managed_refresh()}
            </Button>
          )}
        </div>
        {!stale && alternatives.length > 1 && (
          <div className="min-w-0 flex-[1_1_18rem]">
            <Select
              wrap
              label={m.benchmark_diff_other()}
              value={selected}
              onValueChange={setSelected}
              options={Object.fromEntries(
                alternatives.map((item) => [
                  pairKey(item.pair),
                  [item.title, shortenIdentifier(item.pair[1], peers)].filter(Boolean).join(' · '),
                ]),
              )}
            />
          </div>
        )}
      </div>
      {stale ? (
        <p role="alert">{m.benchmark_sheet_stale()}</p>
      ) : (
        <>
          <Review key={selected + visit} accountId={accountId} first={first} second={second} />
          <div className={row}>{back}</div>
        </>
      )}
    </>
  );
}
