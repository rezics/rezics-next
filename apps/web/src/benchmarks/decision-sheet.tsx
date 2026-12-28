import { Menu } from '@rezics/ui/menu';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useQueries } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { AccountSync } from '../account-sync';
import { sheetPrivacy, syncConsent, syncRemoval } from './decision-privacy';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { PageHeading } from '../shell/page-heading';
import { useSubjectLabels } from '../subject/public-labels';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { originName } from './evidence-controls';
import { DecisionRecord } from './decision-record';
import { SheetComparison } from './sheet-comparison';
import { SheetFile } from './sheet-file';
import { SheetActions } from './sheet-actions';
import { capacity, pairKey, type Requirement, type Sheet } from './decision-data';
import { type DecisionStore, useDecisionStore, useSheetReview } from './decision-store';
import { openBenchmark, restoreBenchmarkLink, returnedChoices } from './navigation';
import { checkRequirement, requirementFacts, type Evidence } from './requirement';
import { Attribution, Method, mismatchNames } from './report-facts';
import { reportIdentity, Score } from './report-score';
import { help, href, link, Multiline, row, Text } from './shared';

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
  const {
    rows,
    comparable,
    shared,
    conflict,
    mismatches,
    reversed,
    split,
    first,
    changed,
    unresolved,
    eligible,
    complete,
    operator,
    address,
    judgment,
  } = requirementFacts(evidence, item, pair);
  return (
    <>
      {changed && (
        <div className={row}>
          <p role="status">{m.benchmark_sheet_changed()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            onClick={() => change({ ...item, stamp: evidence.stamp, target: null })}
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
            <Menu
              title={originName(report.origin) + ' · ' + m.candidate_source()}
              trigger={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ui-control-sm h-auto max-w-full px-1 whitespace-normal"
                >
                  {originName(report.origin)} · {m.candidate_source()}
                </Button>
              }
              content={<Attribution report={report} publisherInHeading />}
            />
          </div>
          {[a, b].map((result, i) => {
            const side = i === 0 ? 'A' : 'B';
            const outcome = result && judgment(result.score);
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
                {outcome && (
                  <span className={outcome.meets ? 'text-sm font-semibold' : 'text-sm'}>{outcome.label}</span>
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
        <a className={link + ' justify-self-start underline'} href={address}>
          {m.benchmark_release_compare()}
        </a>
      )}
    </>
  );
}

function SheetEditor({
  accountId,
  store,
  compare,
}: {
  accountId: string | null;
  store: DecisionStore;
  compare: () => void;
}) {
  const { save, error } = store;
  const saved = store.sheets[0]!;
  const [draft, setDraft] = useState<Sheet>();
  const [confirmed, setConfirmed] = useState(false);
  const sheet = draft ?? saved;
  const { pair, rows } = sheet;
  useSheetReview(store, !!draft);
  useAuthoringDeparture(!!draft, false, 'decision-sheet');
  const checks = useQueries({
    queries: rows.map((item) => ({
      queryKey: ['benchmarks', 'sheet', getLocale(), accountId, store.revision, pair, item.id, item.against],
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
  const labels = useSubjectLabels(ids);
  const identity = reportIdentity(ids, labels);
  return (
    <>
      <SheetActions accountId={accountId} compare={compare} store={store} dirty={!!draft} checks={checks} />
      <form
        className="grid min-w-0 gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (draft && (await save(draft))) {
            setDraft((current) => (current === draft ? undefined : current));
            setConfirmed(true);
          }
        }}
      >
        <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-1 @2xl:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
          <div
            className={
              row +
              ' col-span-full justify-between @max-2xl:gap-x-1.5 @max-2xl:text-sm @2xl:col-span-1 @2xl:justify-start'
            }
          >
            <span className="font-semibold">
              {m.benchmark_sheet_rows()} · {rows.length}/{capacity}
            </span>
            <Button
              type="button"
              variant="outline"
              className="ui-control @max-2xl:px-2"
              disabled={checks.some((check) => check.isFetching)}
              onClick={() => checks.forEach((check) => void check.refetch())}
            >
              {m.managed_refresh()}
            </Button>
            <DecisionRecord saved={saved} dirty={!!draft} checks={checks} labels={labels} store={store} />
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
          {error
            ? draft && <p role="alert">{error}</p>
            : confirmed && !draft && <p role="status">{m.benchmark_saved()}</p>}
        </div>
      </form>
    </>
  );
}

export function DecisionSheet({ accountId }: { accountId: string | null }) {
  const store = useDecisionStore(accountId);
  const { state, sheet, error, load } = store;
  const [review, setReview] = useState(false);
  useSheetReview(store, review);
  const key = sheet && pairKey(sheet.pair) + (review ? '/review' : '');
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!state) return;
    const next = key ?? '';
    const changed = previous.current !== undefined && previous.current !== next;
    previous.current = next;
    if (changed) heading.current?.focus();
  }, [key, state]);
  return (
    <>
      <PageHeading className="justify-self-start" tabIndex={-1} ref={heading}>
        {review ? m.benchmark_diff_compare() : m.benchmark_sheet()}
      </PageHeading>
      <p className={help}>{store.adapter && !store.enabled ? syncConsent() : sheetPrivacy(store.enabled)}</p>
      {store.adapter && <AccountSync adapter={store.adapter} onApplied={store.refresh} />}
      {sheet ? (
        review ? (
          <SheetComparison
            accountId={accountId}
            store={store}
            close={() => {
              setReview(false);
              if (!store.current()) store.load();
            }}
          />
        ) : (
          <SheetEditor
            key={key + '/' + store.revision}
            store={store}
            accountId={accountId}
            compare={() => setReview(true)}
          />
        )
      ) : state?.invalid ? (
        <p role="alert">{m.benchmark_sheet_invalid()}</p>
      ) : (
        state && (
          <div className={row}>
            <p>{m.benchmark_sheet_empty()}</p>
            <SheetFile accountId={accountId} store={store} />
          </div>
        )
      )}
      {!sheet && error && (
        <div className={row}>
          <p role="alert">{error}</p>
          <Button onClick={load}>{m.knowledge_retry()}</Button>
        </div>
      )}
      {!review && sheet && sheet.rows.length < capacity && (
        <div className={row}>
          <a className={link + ' underline'} href={href({ view: 'reports' })}>
            {m.benchmark_reports()}
          </a>
          <span className={help}>{m.benchmark_sheet_more()}</span>
        </div>
      )}
      {state?.invalid && (
        <NativeDisclosure label={m.benchmark_sheet_clear()}>
          <div className={row}>
            <p>
              {m.benchmark_sheet_confirm()} {store.enabled && syncRemoval()}
            </p>
            <Button className="ui-control" variant="destructive" onClick={store.remove}>
              {m.benchmark_sheet_clear()}
            </Button>
          </div>
        </NativeDisclosure>
      )}
    </>
  );
}
