import { ExportAnswers } from './conversation';
import {
  benchmarkPriceFrontier,
  cohortKey,
  judgmentInstruction,
  type BenchmarkDetail,
  type BenchmarkRun,
} from '@rezics/document/benchmarks';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { SubjectLink, useSubjectLabels, type Labels } from '../subject/public-labels';
import { Answer, Battle, Identity, Remove } from './evidence';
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
  Text,
  type Providers,
  type Send,
} from './shared';

type Actions = { detail: BenchmarkDetail; send: Send | null; locked: boolean };
type Props = Actions & { labels: Labels };
const taskName = (index: number) => m.benchmark_task({ n: String(index + 1) });

function Rankings({ detail }: { detail: BenchmarkDetail }) {
  const [page, setPage] = useState(0);
  const [sort, order] = useState<'score' | 'durationMs' | 'costUsd' | 'tokensPerSecond' | 'tasks'>('score');
  const [source, filter] = useState('');
  const [cost, capCost] = useState('');
  const [time, capTime] = useState('');
  const [efficient, setEfficient] = useState(false);
  const candidates = detail.rankings.filter(
    (item) =>
      (!source || item.origin === source) &&
      (!cost || (item.costUsd !== null && item.costUsd <= Number(cost))) &&
      (!time || (item.durationMs !== null && item.durationMs <= Number(time))),
  );
  const filtered = efficient ? benchmarkPriceFrontier(detail, candidates) : candidates;
  const ascending = sort === 'durationMs' || sort === 'costUsd' || (sort === 'score' && detail.lowerIsBetter);
  filtered.sort((a, b) => {
    const x = a[sort],
      y = b[sort];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return ascending ? x - y : y - x;
  });
  const offset = Math.min(page, Math.max(0, Math.ceil(filtered.length / 12) - 1)) * 12;
  const rankings = filtered.slice(offset, offset + 12);
  const labels = useSubjectLabels([...new Set(rankings.map((item) => item.releaseId))]);
  const arena = detail.mode === 'arena';
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className={heading}>{m.benchmark_rankings()}</h2>
      <p className={help}>
        {detail.lowerIsBetter ? m.benchmark_lower() : m.benchmark_higher()} · {m.benchmark_ranking_help()}
      </p>
      {arena && (
        <p className={help}>
          {m.benchmark_arena_score()} {m.benchmark_blind()}
        </p>
      )}
      {detail.mode === 'judgment' && (
        <p className={help}>
          {detail.visibility === 'private' ? m.benchmark_private_judgment() : m.benchmark_judgment_score()}
        </p>
      )}
      {detail.mode === 'exact' && <p className={help}>{m.benchmark_exact_score()}</p>}
      {detail.mode === 'rubric' && <p className={help}>{m.benchmark_judge_score()}</p>}
      {detail.rankings.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onChange={() => setPage(0)}>
          <Select
            label={m.library_sort_by()}
            value={sort}
            onChange={(e) => order(e.currentTarget.value as typeof sort)}
            options={{
              score: detail.metric ?? m.benchmark_score(),
              costUsd: m.benchmark_cost(),
              durationMs: m.benchmark_duration(),
              tokensPerSecond: m.benchmark_speed(),
              tasks: m.benchmark_coverage(),
            }}
          />
          <Select
            label={m.candidate_source()}
            value={source}
            onChange={(e) => filter(e.currentTarget.value)}
            options={{
              '': m.favorites_filter_all(),
              platform: m.benchmark_platform(),
              external: m.benchmark_external(),
              declared: m.benchmark_declared(),
            }}
          />
          <Text
            type="number"
            min={0}
            step="any"
            label={m.guide_maximum() + ' · ' + m.benchmark_cost()}
            value={cost}
            onChange={(e) => capCost(e.currentTarget.value)}
          />
          <Text
            type="number"
            min={0}
            step="any"
            label={m.guide_maximum() + ' · ' + m.benchmark_duration()}
            value={time}
            onChange={(e) => capTime(e.currentTarget.value)}
          />
        </div>
      )}
      {(efficient || detail.rankings.some((item) => item.costUsd !== null && item.tasks === detail.taskCount)) && (
        <div className={row}>
          <Button
            size="sm"
            variant={efficient ? 'default' : 'outline'}
            aria-pressed={efficient}
            onClick={() => {
              setEfficient(!efficient);
              setPage(0);
            }}
          >
            {m.benchmark_value()}
          </Button>
          {efficient && <p className={help}>{m.benchmark_value_help()}</p>}
        </div>
      )}
      {!rankings.length ? (
        <p>{m.benchmark_empty()}</p>
      ) : (
        <>
          <Table aria-label={m.benchmark_rankings()} className="tabular-nums">
            <TableHeader>
              <TableRow>
                <TableHead>{m.conversation_release()}</TableHead>
                <TableHead>{detail.metric ?? m.benchmark_score()}</TableHead>
                <TableHead>{m.benchmark_coverage()}</TableHead>
                <TableHead>{m.benchmark_samples()}</TableHead>
                <TableHead>{m.benchmark_cost()}</TableHead>
                <TableHead>{m.benchmark_duration()}</TableHead>
                <TableHead>{m.benchmark_speed()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rankings.map((item) => (
                <TableRow key={cohortKey(item)}>
                  <TableCell className="min-w-56">
                    <Identity model={item} labels={labels} />
                    {!arena && (
                      <a className={link} href={href({ id: detail.id, releaseId: item.releaseId })}>
                        {m.authored_evidence()}
                      </a>
                    )}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {number(item.score, 6)}
                    {detail.mode !== 'reported' && item.score !== null && (
                      <meter
                        className="block h-2 w-20"
                        aria-label={m.benchmark_score()}
                        value={item.score}
                        min={0}
                        max={1}
                      />
                    )}
                  </TableCell>
                  <TableCell>
                    {item.tasks} / {detail.taskCount}
                  </TableCell>
                  <TableCell>{number(item.samples)}</TableCell>
                  <TableCell>{number(item.costUsd, 8)}</TableCell>
                  <TableCell>{number(item.durationMs, 1)}</TableCell>
                  <TableCell>{number(item.tokensPerSecond, 1)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className={row}>
            {offset > 0 && (
              <Button variant="outline" onClick={() => setPage(offset / 12 - 1)}>
                {m.geography_previous()}
              </Button>
            )}
            {offset + 12 < filtered.length && (
              <Button variant="outline" onClick={() => setPage(offset / 12 + 1)}>
                {m.geography_next()}
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Task({ detail, index, labels }: Pick<Props, 'detail' | 'labels'> & { index: number }) {
  const task = detail.tasks[index]!;
  return (
    <section className="grid min-w-0 gap-2">
      <h2 className={heading}>{taskName(index)}</h2>
      {task.workId && (
        <p className={help}>
          <SubjectLink labels={labels} id={task.workId} fallback={task.workId} /> · {m.exact_revision_id()}{' '}
          {task.revision}
        </p>
      )}
      <p className={prose} dir="auto">
        {task.input}
      </p>
      <NativeDisclosure label={m.creator_edition_details_digest()}>
        <code>{task.digest}</code>
      </NativeDisclosure>
    </section>
  );
}

function Rating({ detail, index, send, locked }: Actions & { index: number }) {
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
        send && (
          <div className={row}>
            {[1, 2, 3, 4, 5].map((rating) => (
              <Button
                variant="outline"
                className="ui-control"
                key={rating}
                disabled={locked}
                onClick={() => send({ kind: 'rate', id: detail.id, task: index, rating })}
              >
                {rating} ★
              </Button>
            ))}
          </div>
        )
      )}
    </section>
  );
}

function Results(props: Props) {
  const { detail, labels } = props;
  const [task, choose] = useState<number>();
  const tasks = [...new Set(detail.runs.map((run) => run.task))];
  if (!tasks.length) return <p className={help}>{m.benchmark_empty()}</p>;
  const index = task !== undefined && tasks.includes(task) ? task : tasks[0]!;
  const runs = detail.runs.filter((run) => run.task === index);
  return (
    <div className="grid min-w-0 gap-5">
      <Select
        label={m.benchmark_evidence_task()}
        options={Object.fromEntries(tasks.map((id) => [id, taskName(id)]))}
        value={index}
        onChange={(e) => choose(Number(e.currentTarget.value))}
      />
      <Task detail={detail} labels={labels} index={index} />
      <Compare key={index} {...props} runs={runs} />
    </div>
  );
}

function Compare({ runs, ...props }: Props & { runs: BenchmarkRun[] }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const first = runs.find((run) => run.id === a) ?? runs[0]!;
  const rest = runs.filter((run) => run !== first);
  const second = rest.find((run) => run.id === b) ?? rest[0];
  const options = (items: BenchmarkRun[]) =>
    Object.fromEntries(
      items.map((item) => [
        item.id,
        [
          props.labels.get(item.releaseId) ?? item.releaseId,
          item.provider,
          date(item.createdAt),
          '#' + (runs.indexOf(item) + 1),
        ].join(' · '),
      ]),
    );
  return (
    <div className="grid min-w-0 gap-3">
      <h2 className={heading}>{second ? m.board_compare_action() : m.authored_evidence()}</h2>
      <div className={second ? columns : 'grid'}>
        {[first, second].map(
          (answer, side) =>
            answer && (
              <section key={side} className="grid min-w-0 content-start gap-4">
                {second && (
                  <Select
                    label={side === 0 ? 'A' : 'B'}
                    value={answer.id}
                    options={options(side === 0 ? runs : rest)}
                    onChange={(e) => (side === 0 ? setA : setB)(e.currentTarget.value)}
                  />
                )}
                <Answer key={answer.id} run={answer} {...props} />
              </section>
            ),
        )}
      </div>
      <ExportAnswers detail={props.detail} task={first.task} answers={second ? [first, second] : [first]} />
    </div>
  );
}

export function Version({
  detail,
  providers,
  releaseId,
  send,
  locked,
}: Actions & { providers: Providers; releaseId: string | undefined }) {
  const arena = detail.mode === 'arena';
  const [panel, setPanel] = useState(
    releaseId || (arena && detail.battles.length) ? 'evidence' : detail.rankings.length ? 'rankings' : 'tasks',
  );
  const [task, setTask] = useState(0);
  const visited = useVisitedTabs(panel);
  const labels = useSubjectLabels([
    ...new Set([
      detail.subjectId,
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
    <>
      <header className="grid min-w-0 gap-3">
        <div className={row}>
          <SubjectLink id={detail.subjectId} labels={labels} fallback={m.benchmark_subject()} />
          <a className={link} href={href({ subjectId: detail.subjectId })}>
            {m.benchmark_versions()}
          </a>
          {send && detail.owned && <Remove id={detail.id} send={send} locked={locked} />}
        </div>
        <PageHeading>
          {detail.title} · {detail.version}
        </PageHeading>
        <p className={help}>
          {detail.publisher} · {date(detail.createdAt)} · {detail.category} · {modes()[detail.mode]} ·{' '}
          {outputTypes()[detail.outputType]} ·{' '}
          {detail.visibility === 'private' ? m.library_visibility_private() : m.library_visibility_public()}
        </p>
        {instruction && (
          <p className={prose} dir="auto">
            {instruction}
          </p>
        )}
        {detail.rubric && detail.judge && (
          <NativeDisclosure label={m.benchmark_rubric()}>
            <SubjectLink labels={labels} id={detail.judge.releaseId} fallback={detail.judge.releaseId} /> ·{' '}
            {detail.judge.provider}
            <p className={prose}>{detail.rubric}</p>
          </NativeDisclosure>
        )}
        {releaseId && (
          <div className={row}>
            <SubjectLink id={releaseId} labels={labels} fallback={releaseId} />
            <a className={link} href={href({ id: detail.id })}>
              {m.benchmark_all_releases()}
            </a>
          </div>
        )}
        {detail.jobs.length > 0 && (
          <NativeDisclosure label={m.benchmark_jobs() + ' · ' + detail.jobs.length}>
            {detail.jobs.map((job) => (
              <div className={row} key={job.id}>
                {taskName(job.task)} · {job.state === 'pending' ? m.benchmark_pending() : m.orders_status_failed()}
                {send && <Remove id={detail.id} entryId={job.id} send={send} locked={locked} />}
              </div>
            ))}
          </NativeDisclosure>
        )}
      </header>
      <Tabs value={panel} onValueChange={(value) => setPanel(String(value))} className="min-w-0 gap-5">
        <div className="overflow-x-auto pb-2">
          <TabsList variant="line">
            <TabsTrigger value="rankings">{m.benchmark_rankings()}</TabsTrigger>
            <TabsTrigger value="evidence">{arena ? m.benchmark_arena() : m.authored_evidence()}</TabsTrigger>
            <TabsTrigger value="tasks">{m.benchmark_tasks()}</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="rankings" keepMounted={visited.includes('rankings')}>
          <Rankings detail={detail} />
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
            <Results {...common} />
          )}
        </TabsContent>
        <TabsContent value="tasks" keepMounted={visited.includes('tasks')} className="min-w-0">
          <div className="grid min-w-0 gap-5">
            {detail.tasks.length > 1 && (
              <Select
                label={m.benchmark_tasks()}
                value={task}
                disabled={locked}
                options={Object.fromEntries(detail.tasks.map((_, i) => [i, taskName(i)]))}
                onChange={(e) => setTask(Number(e.currentTarget.value))}
              />
            )}
            <Task detail={detail} index={task} labels={labels} />
            <Rating detail={detail} index={task} send={send} locked={locked} />
            {send && (
              <Participate
                key={task}
                detail={detail}
                task={task}
                providers={providers}
                labels={labels}
                send={(action, confirmed) =>
                  send(action, () => {
                    confirmed?.();
                    setPanel('evidence');
                  })
                }
                locked={locked}
              />
            )}
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
