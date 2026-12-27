import { usePairedPage, type EvidencePages } from './paired-page';
import { websiteSignInHref } from '../session/return-target';
import { useLocation, useRouter } from '@tanstack/react-router';
import { leaveVersion, versionReturn, type AnswerChoice, type VersionChoices } from './version-visit';
import { ExportAnswers } from './conversation';
import {
  cohortKey,
  judgmentInstruction,
  type BenchmarkAnswer,
  type BenchmarkDetail,
  type BenchmarkRun,
  type BenchmarkRanking,
} from '@rezics/document/benchmark-tasks';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { defaults, filterLabel, rankingRows, Rankings, type RankingOrder } from './rankings';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { SubjectLink, useSubjectLabels, type Labels } from '../subject/public-labels';
import { originName, Remove } from './evidence-controls';
import { Answer, Battle, conditions, Identity } from './evidence';
import { Participate } from './participate';
import {
  columns,
  date,
  heading,
  help,
  href,
  link,
  modes,
  number,
  outputTypes,
  prose,
  row,
  Select,
  taskName,
  type Providers,
  type Send,
} from './shared';

type Actions = { detail: BenchmarkDetail; send: Send | null; locked: boolean };
type Props = Actions & { labels: Labels };

function Task({ detail, index, labels }: Pick<Props, 'detail' | 'labels'> & { index: number }) {
  const task = detail.tasks[index]!;
  return (
    <section className="grid min-w-0 gap-2">
      <h2 className={heading}>{taskName(index)}</h2>
      {task.workId && (
        <p className={help}>
          <SubjectLink labels={labels} id={task.workId} />
        </p>
      )}
      <p className={prose} dir="auto">
        {task.input}
      </p>
      <NativeDisclosure label={task.revision ? m.statements_line_source_details() : m.creator_edition_details_digest()}>
        {task.revision && (
          <p>
            {m.exact_revision_id()} <ResourceIdentifier label={m.exact_revision_id()} value={task.revision} full />
          </p>
        )}
        {task.revision && <span>SHA-256 </span>}
        <ResourceIdentifier label={m.creator_edition_details_digest()} value={task.digest} full />
      </NativeDisclosure>
    </section>
  );
}

function Rating({ detail, index, send, locked, signIn }: Actions & { index: number; signIn: string }) {
  const { myRating: mine, ratings } = detail.tasks[index]!;
  const n = ratings?.reduce((sum, value) => sum + value, 0) ?? 0;
  if (detail.mode !== 'judgment' || detail.visibility === 'private') return null;
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">{m.benchmark_rate()}</h3>
      <p className={help}>{m.benchmark_delayed()}</p>
      {ratings && n > 0 && (
        <NativeDisclosure label={m.benchmark_readers() + ' · n = ' + n}>
          <ol className="grid gap-1 max-w-lg text-sm tabular-nums">
            {ratings.map((count, i) => (
              <li key={i} className="flex items-center gap-3">
                <span>{i + 1} ★</span>
                <meter aria-label={String(i + 1) + ' ★'} className="h-3 flex-1" min={0} max={n} value={count} />
                <span>
                  {number((100 * count) / n, 1)}% ({count})
                </span>
              </li>
            ))}
          </ol>
        </NativeDisclosure>
      )}
      {mine ? (
        <p>
          {m.benchmark_vote_recorded()} · {mine} ★
        </p>
      ) : (
        <div className={row}>
          {[1, 2, 3, 4, 5].map((rating) =>
            send ? (
              <Button
                variant="outline"
                className="ui-control"
                key={rating}
                disabled={locked}
                onClick={() => send({ kind: 'rate', id: detail.id, task: index, rating })}
              >
                {rating} ★
              </Button>
            ) : (
              <a
                key={rating}
                className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                href={signIn}
                aria-description={m.account_sign_in()}
              >
                {rating} ★
              </a>
            ),
          )}
        </div>
      )}
    </section>
  );
}

type Answers = {
  pair: ReturnType<typeof usePairedPage>;
  restart: ReactNode;
  choice: AnswerChoice | undefined;
  remember: (choice: AnswerChoice) => void;
};

function Results({ rows, selected, ...props }: Props & Answers & { rows: BenchmarkRanking[]; selected: string[] }) {
  const { detail, labels } = props;
  const allowed = new Set(rows.map(cohortKey));
  const { pair } = props;
  const available = pair?.state === 'ready' ? [...detail.runs, ...pair.runs] : detail.runs;
  const runs = available.filter((run) => allowed.has(cohortKey(run)));
  // A version contains a page of answers, not the evidence behind every ranking.
  const groups = selected.length ? selected.map((key) => runs.filter((run) => cohortKey(run) === key)) : [runs];
  const tasks = detail.tasks.flatMap((_, index) =>
    groups.every((group) => group.some((run) => run.task === index)) ? [index] : [],
  );
  const [index, choose] = useState(props.choice?.task ?? tasks[0]);
  if (pair?.state === 'restart') return props.restart;
  if (pair?.state === 'pending') return <p role="status">{m.candidate_loading()}</p>;
  if (pair?.state === 'failed')
    return (
      <div className={row}>
        <p role="alert">{m.benchmark_unavailable()}</p>
        <Button variant="outline" disabled={pair.busy} onClick={pair.retry}>
          {m.knowledge_retry()}
        </Button>
      </div>
    );
  if (!tasks.length && !selected.length && !rows.length) return <p className={help}>{m.benchmark_empty()}</p>;
  if (!tasks.length)
    return (
      <div className="grid gap-2">
        {selected.map((key) => {
          const item = rows.find((row) => cohortKey(row) === key);
          return item && <Identity key={key} model={item} labels={labels} />;
        })}
        <p role="status">{m.benchmark_no_evidence()}</p>
      </div>
    );
  return (
    <div className="grid min-w-0 gap-4">
      {pair && (
        <p className={help}>
          A · {m.subject_connections_page_status({ page: pair.numbers[0]! })} · B ·{' '}
          {m.subject_connections_page_status({ page: pair.numbers[1]! })}
        </p>
      )}
      <Select
        label={pair ? m.benchmark_tasks() : m.benchmark_evidence_task()}
        options={{
          ...(index === undefined || !tasks.includes(index) ? { '': '—' } : {}),
          ...Object.fromEntries(tasks.map((id) => [id, taskName(id)])),
        }}
        value={index !== undefined && tasks.includes(index) ? String(index) : ''}
        onValueChange={(value) => choose(value === '' ? undefined : Number(value))}
      />
      {index !== undefined && tasks.includes(index) ? (
        <>
          <Task detail={detail} labels={labels} index={index} />
          <Compare key={index} {...props} groups={groups.map((group) => group.filter((run) => run.task === index))} />
        </>
      ) : (
        <p role="status">{m.benchmark_no_evidence()}</p>
      )}
    </div>
  );
}

function Compare({ groups, choice, remember, ...props }: Props & Answers & { groups: BenchmarkRun[][] }) {
  const task = groups[0]![0]!.task;
  const previous = choice?.task === task ? choice : undefined;
  const [left, setLeft] = useState(previous?.left ?? groups[0]![0]!.id);
  const [right, setRight] = useState(previous?.right ?? groups[1]?.[0]?.id ?? '');
  useLayoutEffect(() => {
    if (!previous || previous.left !== left || previous.right !== right) remember({ task, left, right });
  }, [previous, remember, task, left, right]);
  const first = groups[0]!.find((run) => run.id === left);
  const other = groups[1] ?? groups[0]!.filter((run) => run.id !== left);
  const second = other.find((run) => run.id === right);
  const missing = !first || (!!right && !second);
  const choices = (runs: BenchmarkRun[], allowNone: boolean) => ({
    ...(allowNone ? { '': '—' } : {}),
    ...Object.fromEntries(
      runs.map((item, i) => [
        item.id,
        [
          '#' + (i + 1),
          ...(groups[1]
            ? []
            : [
                props.labels.get(item.releaseId) ??
                  shortenIdentifier(
                    item.releaseId,
                    runs.map((run) => run.releaseId),
                  ),
                item.provider,
                originName(item.origin),
                conditions(item),
              ]),
          date(item.createdAt),
        ].join(' · '),
      ]),
    ),
  });
  return (
    <div className="grid min-w-0 gap-4">
      <div className={columns + ' empty:hidden'}>
        {(groups[0]!.length > 1 || !first) && (
          <Select
            label={'A · ' + m.benchmark_output()}
            value={first?.id ?? ''}
            options={choices(
              groups[0]!.filter((run) => run.id !== right),
              !first,
            )}
            onValueChange={setLeft}
          />
        )}
        {(other.length > 1 || (!groups[1] && other.length > 0) || (!!right && !second)) && (
          <Select
            label={'B · ' + m.board_compare_with()}
            value={second?.id ?? ''}
            options={choices(other, !groups[1] || !second)}
            onValueChange={setRight}
          />
        )}
      </div>
      {missing && <p role="status">{m.benchmark_no_evidence()}</p>}
      <div className={second ? columns : 'grid min-w-0'}>
        {first && <Answer side="A" key={first.id} run={first} {...props} />}
        {second && <Answer side="B" key={second.id} run={second} {...props} />}
      </div>
      {first && !missing && (
        <ExportAnswers detail={props.detail} task={first.task} answers={second ? [first, second] : [first]} />
      )}
    </div>
  );
}

// Keep the user's comparison intent when an evidence page fails and the results unmount.
export function useResultSelection(cohort: string | undefined, saved: VersionChoices | undefined) {
  const [preferred, setPanel] = useState<string | undefined>(saved?.panel ?? (cohort ? 'evidence' : undefined));
  const [filters, change] = useState(saved?.filters ?? defaults);
  const [selected, select] = useState<string[]>(saved?.selected ?? (cohort ? [cohort] : []));
  const [sort, order] = useState<RankingOrder>(saved?.order ?? 'score');
  const [anchor, locate] = useState(saved ? saved.anchor : cohort);
  const [pages, setPages] = useState<EvidencePages>(() => saved?.pages ?? new Map());
  const [answers, setAnswers] = useState(() => saved?.answers ?? new Map<string, AnswerChoice>());
  return {
    preferred,
    setPanel,
    filters,
    change,
    selected,
    select,
    sort,
    order,
    anchor,
    locate,
    answers,
    setAnswers,
    pages,
    setPages,
  };
}

export function Version({
  pageStart,
  accountId,
  history,
  visit,
  updatedAt,
  detail,
  providers,
  releaseId,
  pager,
  restart,
  selection,
  cursor,
  send,
  locked,
}: Actions & {
  pageStart: Ref<HTMLButtonElement>;
  accountId: string | null;
  history: string[];
  visit: ReturnType<typeof versionReturn>;
  updatedAt: number;
  providers: Providers;
  releaseId: string | undefined;
  pager: ReactNode;
  restart: ReactNode;
  selection: ReturnType<typeof useResultSelection>;
  cursor: string | undefined;
}) {
  const arena = detail.mode === 'arena';
  const router = useRouter();
  const { preferred, setPanel, filters, selected, sort, order, anchor, locate, answers, setAnswers } = selection;
  function select(next: string[]) {
    if (selected.length !== next.length || selected.some((key, i) => key !== next[i])) {
      setAnswers(new Map());
      selection.setPages(new Map());
    }
    selection.select(next);
  }
  function change(next: typeof filters) {
    setAnswers(new Map());
    selection.change(next);
  }
  function remember(choice: AnswerChoice) {
    setAnswers((previous) => new Map(previous).set(windowKey, choice));
  }
  // A public task is immutable. A sign-in destination may identify it but never an answer or a vote.
  const fragment = useLocation({ select: (location) => location.hash });
  const requested = /^#?task-([1-9][0-9]?)(?:-(run|submit))?$/.exec(fragment);
  const target = requested && Number(requested[1]) <= detail.taskCount ? Number(requested[1]) - 1 : undefined;
  const [initial] = useState(
    target !== undefined
      ? 'tasks'
      : arena && (detail.battles.length || pager)
        ? 'evidence'
        : detail.rankings.length
          ? 'rankings'
          : detail.runs.length
            ? 'evidence'
            : 'tasks',
  );
  const panel = preferred ?? initial;
  const [task, setTask] = useState(visit?.choices.task ?? target ?? 0);
  const taskAnchor = 'task-' + (task + 1);
  const intent =
    task === target && (requested?.[2] === 'run' || requested?.[2] === 'submit') ? requested[2] : undefined;
  const taskAddress = href({ id: detail.id, ...(releaseId ? { releaseId } : {}) }) + '#' + taskAnchor;
  const root = useRef<HTMLDivElement>(null);
  function rankingNode(key: string | undefined) {
    if (!root.current || !key) return;
    return Array.from(root.current.querySelectorAll<HTMLElement>('[data-ranking-key]')).find(
      (node) => node.dataset.rankingKey === key,
    );
  }
  useLayoutEffect(() => {
    if (!visit || versionReturn(router, accountId) !== visit || !root.current) return;
    const document = root.current.ownerDocument;
    if (document.activeElement !== document.body && document.activeElement?.id !== 'main-content') return;
    const answer = Array.from(root.current.querySelectorAll<HTMLElement>('[data-answer-id]')).find(
      (node) => node.dataset.answerId === visit.run,
    );
    const target =
      answer?.querySelector('a') ??
      rankingNode(visit.ranking)?.querySelector('a') ??
      root.current.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }, [visit, router, accountId]);
  const rows = rankingRows(detail, releaseId, filters);
  const pair = usePairedPage({
    selected:
      panel === 'evidence' && !arena && selected.every((key) => rows.some((item) => cohortKey(item) === key))
        ? selected
        : [],
    detail,
    current: { cursor, number: history.length + 1 },
    accountId,
    releaseId,
    updatedAt,
    pages: selection.pages,
    remember: selection.setPages,
  });
  const windowKey = pair?.state === 'ready' ? pair.key : (cursor ?? '');
  const opener = useRef<HTMLButtonElement | null>(null);
  const landing = useRef<HTMLButtonElement>(null);
  const rankingTab = useRef<HTMLButtonElement>(null);
  const focus = useRef<'evidence' | 'rankings' | null>(null);
  // A submission receipt identifies the version only. Never label a previous or concurrent
  // sample as this answer. Resolve a single new owned match on the refreshed first page.
  const submission = useRef<{ answer: BenchmarkAnswer; task: number; seen: Set<string> } | null>(null);
  const [submitted, setSubmitted] = useState<string>();
  useLayoutEffect(() => {
    const attempt = submission.current;
    if (!attempt || locked) return;
    submission.current = null;
    const { answer, task, seen } = attempt;
    const key = cohortKey({ ...answer, origin: answer.source ? 'external' : 'declared' });
    const matches = detail.runs.filter(
      (run) =>
        run.owned &&
        !seen.has(run.id) &&
        run.task === task &&
        cohortKey(run) === key &&
        run.output === answer.output &&
        run.source === answer.source,
    );
    const run = matches.length === 1 ? matches[0] : undefined;
    if (!run) return;
    change(defaults);
    select([key]);
    setAnswers(new Map([['', { task, left: run.id, right: '' }]]));
    setSubmitted(run.id);
    focus.current = 'evidence';
    setPanel('evidence');
  });
  useLayoutEffect(() => {
    if (focus.current !== panel) return;
    focus.current = null;
    const target =
      panel === 'evidence'
        ? landing.current
        : opener.current?.isConnected
          ? opener.current
          : (rankingNode(anchor)?.querySelector('button') ?? rankingTab.current);
    if (target?.isConnected) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: panel === 'evidence' ? 'start' : 'center' });
    }
  }, [panel]);
  const visited = useVisitedTabs(panel);
  const labels = useSubjectLabels([
    ...new Set([
      detail.subjectId,
      ...rows.filter((item) => selected.includes(cohortKey(item))).map((item) => item.releaseId),
      ...(releaseId ? [releaseId] : []),
      ...(detail.judge ? [detail.judge.releaseId] : []),
      ...detail.tasks.flatMap((item) => (item.workId ? [item.workId] : [])),
      ...detail.runs.map((run) => run.releaseId),
      ...detail.battles.flatMap((item) =>
        item.reveal ? [item.reveal.left.releaseId, item.reveal.right.releaseId] : [],
      ),
      ...providers.filter((item) => item.outputType === detail.outputType).map((item) => item.releaseId),
    ]),
  ]);
  const common = { detail, labels, send, locked };
  const instruction = detail.mode === 'judgment' ? judgmentInstruction : detail.instruction;
  return (
    <div
      className="contents"
      ref={root}
      onClick={(event) =>
        leaveVersion(router, event, accountId, {
          history,
          panel,
          filters,
          selected,
          order: sort,
          anchor,
          task,
          answers,
          pages: selection.pages,
        })
      }
    >
      <header className="grid min-w-0 gap-2">
        <PageHeading>
          {detail.title} · {detail.version}
        </PageHeading>
        <p className={help}>
          {detail.publisher} · {date(detail.createdAt)} · {detail.category} · {outputTypes()[detail.outputType]} ·{' '}
          {detail.visibility === 'private' ? m.library_visibility_private() : m.library_visibility_public()}
        </p>
        <NativeDisclosure
          label={
            m.benchmark_method() + ' · ' + modes()[detail.mode] + ' · ' + m.benchmark_tasks() + ' ' + detail.taskCount
          }
        >
          <div className="grid gap-2">
            <div className={row}>
              <SubjectLink id={detail.subjectId} labels={labels} fallback={m.benchmark_subject()} />
              <a className={link} href={href({ subjectId: detail.subjectId })}>
                {m.benchmark_versions()}
              </a>
              {send && detail.owned && <Remove detail={detail} send={send} locked={locked} />}
            </div>
            {arena && (
              <p>
                {m.benchmark_arena_score()} {m.benchmark_blind()}
              </p>
            )}
            {detail.mode === 'judgment' && (
              <p>{detail.visibility === 'private' ? m.benchmark_private_judgment() : m.benchmark_judgment_score()}</p>
            )}
            {detail.mode === 'exact' && <p>{m.benchmark_exact_score()}</p>}
            {detail.mode === 'rubric' && <p>{m.benchmark_judge_score()}</p>}
            <p className={help}>{m.benchmark_ranking_help()}</p>
            {instruction && (
              <p className={prose} dir="auto">
                {instruction}
              </p>
            )}
            {detail.rubric && detail.judge && (
              <NativeDisclosure label={m.benchmark_rubric()}>
                <SubjectLink labels={labels} id={detail.judge.releaseId} /> · {detail.judge.provider}
                <p className={prose}>{detail.rubric}</p>
              </NativeDisclosure>
            )}
          </div>
        </NativeDisclosure>
        {releaseId && (
          <div className={row}>
            <SubjectLink id={releaseId} labels={labels} />
            <a className={link} href={href({ id: detail.id })}>
              {m.benchmark_all_releases()}
            </a>
          </div>
        )}
        {detail.jobs.length > 0 && (
          <NativeDisclosure label={m.benchmark_jobs() + ' · ' + detail.jobs.length}>
            {detail.jobs.map((job) => {
              const state = job.state === 'pending' ? m.benchmark_pending() : m.orders_status_failed();
              const reference = shortenIdentifier(
                job.id,
                detail.jobs.map((other) => other.id),
              );
              const identity = (
                <span>
                  {state} · <bdi>{reference}</bdi>
                </span>
              );
              return (
                <div className={row} key={job.id}>
                  <span>
                    {taskName(job.task)} · {identity}
                  </span>
                  {send && (
                    <Remove detail={detail} entry={job} send={send} locked={locked}>
                      {identity}
                    </Remove>
                  )}
                </div>
              );
            })}
          </NativeDisclosure>
        )}
      </header>
      <Tabs value={panel} onValueChange={(value) => setPanel(String(value))} className="min-w-0 gap-3 sm:gap-5">
        <div className="overflow-x-auto">
          <TabsList variant="line">
            <TabsTrigger value="rankings" ref={rankingTab}>
              {m.benchmark_rankings()}
            </TabsTrigger>
            <TabsTrigger value="evidence" ref={pageStart} className="scroll-mt-24">
              {arena ? m.benchmark_arena() : m.authored_evidence()}
            </TabsTrigger>
            <TabsTrigger value="tasks">{m.benchmark_tasks()}</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="rankings" keepMounted={visited.includes('rankings')}>
          <Rankings
            sort={sort}
            order={order}
            anchor={anchor}
            locate={locate}
            detail={detail}
            filtered={rows}
            filters={filters}
            change={(next) => {
              change(next);
              const remaining = rankingRows(detail, releaseId, next);
              const kept = selected.filter((key) => remaining.some((item) => cohortKey(item) === key));
              select(kept);
              locate(anchor && kept.includes(anchor) ? anchor : kept[0]);
            }}
            selected={selected}
            select={select}
            inspect={(keys, button) => {
              locate(keys.at(-1));
              opener.current = button;
              focus.current = 'evidence';
              select(keys);
              setPanel('evidence');
            }}
          />
        </TabsContent>
        <TabsContent value="evidence" keepMounted={visited.includes('evidence')}>
          {arena ? (
            <section className="grid min-w-0 gap-3">
              <p className={help}>{m.benchmark_blind()}</p>
              {detail.battles.length === 0 && <p>{m.benchmark_empty()}</p>}
              {detail.battles.map((battle) => (
                <Battle key={battle.id} battle={battle} {...common} />
              ))}
            </section>
          ) : (
            <div className="grid min-w-0 gap-4">
              <div className={row}>
                <Button
                  ref={landing}
                  variant="outline"
                  size="sm"
                  className="scroll-mt-32"
                  onClick={() => {
                    focus.current = 'rankings';
                    setPanel('rankings');
                  }}
                >
                  ← {m.benchmark_rankings()}
                </Button>
                {selected.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => select([])}>
                    {m.collection_workbench_clear_selection()}
                  </Button>
                )}
              </div>
              {filterLabel(filters) && (
                <div className={row}>
                  <span className={help}>{filterLabel(filters)}</span>
                  <Button size="sm" variant="ghost" onClick={() => change(defaults)}>
                    {m.refinement_clear()}
                  </Button>
                </div>
              )}
              {instruction && (
                <p className={prose} dir="auto">
                  {instruction}
                </p>
              )}
              <Results
                choice={answers.get(windowKey)}
                remember={remember}
                pair={pair}
                restart={restart}
                key={JSON.stringify([cursor, selected, filters, pair?.state, submitted])}
                {...common}
                rows={rows}
                selected={selected}
              />
            </div>
          )}
          {pair?.state !== 'restart' && pager}
        </TabsContent>
        <TabsContent value="tasks" keepMounted={visited.includes('tasks')} className="min-w-0">
          <div id={intent ? taskAnchor + '-' + intent : taskAnchor} className="grid min-w-0 gap-5 scroll-mt-24">
            {detail.tasks.length > 1 && (
              <Select
                label={m.benchmark_tasks()}
                value={String(task)}
                disabled={locked}
                options={Object.fromEntries(detail.tasks.map((_, i) => [i, taskName(i)]))}
                onValueChange={(value) => setTask(Number(value))}
              />
            )}
            {instruction && (
              <p className={prose} dir="auto">
                {instruction}
              </p>
            )}
            <Task detail={detail} index={task} labels={labels} />
            <Rating signIn={websiteSignInHref(taskAddress)} detail={detail} index={task} send={send} locked={locked} />
            {send ? (
              <Participate
                key={task}
                releaseId={releaseId}
                intent={intent}
                detail={detail}
                task={task}
                providers={providers}
                labels={labels}
                send={(action, confirmed) =>
                  send(action, () => {
                    confirmed?.();
                    if (action.kind === 'submit') {
                      submission.current = {
                        answer: action.answer,
                        task: action.task,
                        seen: new Set(detail.runs.map((run) => run.id)),
                      };
                      return;
                    }
                    change(defaults);
                    select([]);
                    setPanel('evidence');
                  })
                }
                locked={locked}
              />
            ) : (
              <section className="grid min-w-0 gap-4 border-t pt-5">
                <h2 className={heading}>{m.benchmark_participate()}</h2>
                <div className={row}>
                  {detail.mode !== 'rubric' && (
                    <a
                      className={buttonVariants({ className: 'ui-control' })}
                      href={websiteSignInHref(taskAddress + '-submit')}
                      aria-description={m.account_sign_in()}
                    >
                      {m.benchmark_submit()}
                    </a>
                  )}
                  {detail.mode !== 'reported' && (
                    <a
                      className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                      href={websiteSignInHref(taskAddress + '-run')}
                      aria-description={m.account_sign_in()}
                    >
                      {m.benchmark_run()}
                    </a>
                  )}
                </div>
              </section>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
