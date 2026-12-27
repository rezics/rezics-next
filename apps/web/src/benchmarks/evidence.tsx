import { websiteSignInHref } from '../session/return-target';
import { cohortKey } from '@rezics/document/benchmark-tasks';
import { ExportAnswers } from './conversation';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import type {
  BenchmarkBattle,
  BenchmarkDetail,
  BenchmarkEvidence,
  BenchmarkRanking,
  BenchmarkRun,
} from '@rezics/document/benchmark-tasks';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { originName, Remove, SourceLink } from './evidence-controls';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { SubjectLink, type Labels } from '../subject/public-labels';
import { graphemePrefix } from '../threads/prose-prefix';
import { columns, date, heading, help, href, link, number, prose, row, taskName, type Send } from './shared';

type Model = Pick<BenchmarkRanking, 'releaseId' | 'provider' | 'origin' | 'settings'>;
export function conditions({ settings }: Model) {
  return (
    m.benchmark_temperature() +
    ' ' +
    number(settings?.temperature, 20) +
    ' · ' +
    m.benchmark_max_tokens() +
    ' ' +
    number(settings?.maxTokens)
  );
}

export function Identity({ model, labels, position }: { model: Model; labels: Labels; position?: number }) {
  const { releaseId, origin, provider } = model;
  return (
    <div className="grid min-w-0 gap-1 text-sm whitespace-normal">
      <div className="flex min-w-0 items-center gap-2 [&>a]:font-semibold [&>a]:text-base [&>a]:min-w-0">
        {position && <span className="text-muted-foreground tabular-nums">#{position}</span>}
        <SubjectLink id={releaseId} labels={labels} />
      </div>
      <p>
        <bdi>{provider}</bdi> · {originName(origin)}
      </p>
      <p className={help}>{conditions(model)}</p>
    </div>
  );
}

export function Summary({ item, total }: { item: BenchmarkRanking; total: number }) {
  return (
    <span className={help + ' flex flex-wrap gap-x-3 tabular-nums'}>
      <span className={item.tasks < total ? 'font-medium text-foreground' : undefined}>
        {m.benchmark_coverage()} {item.tasks} / {total}
      </span>
      <span>
        {m.benchmark_samples()} {number(item.samples)}
      </span>
    </span>
  );
}

function Output({ text, type }: { text: string; type: BenchmarkDetail['outputType'] }) {
  const [allowed, allow] = useState(false);
  if (type === 'code')
    return (
      <pre className={prose}>
        <code>{text}</code>
      </pre>
    );
  if (type === 'text')
    return (
      <p className={prose} dir="auto">
        {text}
      </p>
    );
  const url = catalogueWebUrl(text);
  if (url?.protocol !== 'https:') return <p>{m.benchmark_unavailable()}</p>;
  return (
    <div className="grid justify-items-start gap-2">
      <p className={help}>{m.benchmark_media_warning()}</p>
      {allowed ? (
        <a className={link} href={url.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
          {url.host} ↗
        </a>
      ) : (
        <Button variant="outline" className="ui-control" onClick={() => allow(true)}>
          {m.benchmark_media_reveal()}
        </Button>
      )}
    </div>
  );
}

function Provenance({ evidence, labels }: { evidence: BenchmarkEvidence; labels?: Labels }) {
  return (
    <div className="grid gap-2">
      {labels && <Identity model={evidence} labels={labels} />}
      <SourceLink url={evidence.source} />
      <NativeDisclosure label={m.benchmark_settings()}>
        <div className={row + ' ' + help}>
          <span>
            {m.benchmark_duration()} {number(evidence.durationMs)}
          </span>
          <span>
            {m.benchmark_cost()} {number(evidence.costUsd, 8)}
          </span>
          <span>
            {m.benchmark_input_tokens()} {number(evidence.inputTokens)}
          </span>
          <span>
            {m.benchmark_output_tokens()} {number(evidence.outputTokens)}
          </span>
        </div>
      </NativeDisclosure>
    </div>
  );
}

/** The output is already visible for text and code. Never reveal a media URL or blind attribution here. */
function AnswerSummary({
  side,
  evidence,
  labels,
  output,
  type,
}: {
  side: string;
  evidence: BenchmarkEvidence | undefined;
  labels: Labels;
  output: string;
  type: BenchmarkDetail['outputType'];
}) {
  const preview = type === 'text' || type === 'code' ? graphemePrefix(output, 120) : '';
  return (
    <span className="grid min-w-0 gap-1">
      <span className="font-medium text-foreground">
        {side}
        {evidence && (
          <>
            {' '}
            · <bdi>{labels.get(evidence.releaseId) ?? shortenIdentifier(evidence.releaseId)}</bdi> ·{' '}
            <bdi>{evidence.provider}</bdi> · {originName(evidence.origin)}
          </>
        )}
      </span>
      {evidence && <span>{conditions(evidence)}</span>}
      {preview && (
        <bdi className="line-clamp-2 whitespace-pre-wrap text-foreground">
          {preview}
          {preview.length < output.length && '…'}
        </bdi>
      )}
    </span>
  );
}

type EntryProps = { detail: BenchmarkDetail; labels: Labels; send: Send | null; locked: boolean };
export function Answer({ detail, labels, run, send, locked, side }: EntryProps & { run: BenchmarkRun; side: string }) {
  const condition = cohortKey(run);
  const ranking = detail.rankings.find((item) => cohortKey(item) === condition);
  const ratings = detail.tasks[run.task]?.ratings;
  const samples = ratings?.reduce((sum, count) => sum + count, 0) ?? 0;
  const mean = (data: number[]) => data.reduce((total, n, i) => total + (i + 1) * n, 0);
  return (
    <article data-answer-id={run.id} className="grid min-w-0 content-start gap-2 border-t pt-3">
      <header className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3">
        <h3 className="font-semibold">{side}</h3>
        <Identity model={run} labels={labels} />
      </header>
      <div className="grid min-w-0 gap-1 rounded-lg bg-muted/60 p-3">
        <Output text={run.output} type={detail.outputType} />
        <div className={row + ' justify-between text-sm tabular-nums'}>
          <span>
            {detail.metric ?? m.benchmark_answer_score()} <strong>{number(run.score, 6)}</strong>
          </span>
          <time className={help} dateTime={run.createdAt}>
            {date(run.createdAt)}
          </time>
        </div>
      </div>
      {ranking && (
        <div className={row + ' text-sm tabular-nums'}>
          <span>
            {m.benchmark_overall_score()} <strong>{number(ranking.score, 6)}</strong>
          </span>
          <Summary item={ranking} total={detail.taskCount} />
        </div>
      )}
      <Provenance evidence={run} />
      {run.prediction && (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>★</TableHead>
                <TableHead>{m.benchmark_prediction()}</TableHead>
                <TableHead>{m.benchmark_readers()}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {run.prediction.map((share, index) => (
                <TableRow key={index}>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell>
                    {number(share * 100, 2)}%
                    <meter
                      aria-label={m.benchmark_prediction()}
                      className="block h-2 w-full"
                      value={share}
                      min={0}
                      max={1}
                    />
                  </TableCell>
                  <TableCell>
                    {ratings && samples ? (
                      <>
                        {number((ratings[index]! / samples) * 100, 2)}%
                        <meter
                          aria-label={m.benchmark_readers()}
                          className="block h-2 w-full"
                          value={ratings[index]}
                          min={0}
                          max={samples}
                        />
                      </>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className={help}>
            {m.rwsourcechange_mean()} (★) · {number(mean(run.prediction))} /{' '}
            {ratings && samples ? number(mean(ratings) / samples) : '—'}
          </p>
          <p className={help}>
            {m.benchmark_positive()} (4–5 ★) · {number((run.prediction[3]! + run.prediction[4]!) * 100, 2)}% /{' '}
            {ratings && samples ? number(((ratings[3]! + ratings[4]!) / samples) * 100, 2) + '% · n = ' + samples : '—'}
          </p>
          {!ratings && (
            <p className={help}>
              {detail.visibility === 'private' ? m.benchmark_private_judgment() : m.benchmark_delayed()}
            </p>
          )}
        </>
      )}
      {run.judge && (
        <NativeDisclosure label={m.benchmark_judge_model()}>
          <Provenance evidence={{ ...run.judge, origin: 'platform' }} labels={labels} />
          <p className={prose}>{run.judge.output}</p>
        </NativeDisclosure>
      )}
      {run.owned && send && (
        <div>
          <Remove detail={detail} entry={run} send={send} locked={locked}>
            <AnswerSummary side={side} evidence={run} labels={labels} output={run.output} type={detail.outputType} />
            <time dateTime={run.createdAt}>{date(run.createdAt)}</time>
          </Remove>
        </div>
      )}
    </article>
  );
}

export function Battle({ detail, labels, battle, send, locked }: EntryProps & { battle: BenchmarkBattle }) {
  const choices = {
    left: m.benchmark_prefer({ side: 'A' }),
    right: m.benchmark_prefer({ side: 'B' }),
    tie: m.benchmark_tie(),
    neither: m.benchmark_neither(),
  };
  const sides = ['left', 'right'] as const;
  const votes = ['left', 'right', 'tie', 'neither'] as const;
  const reveal = battle.reveal;
  return (
    <article id={'battle-' + battle.id} className="grid min-w-0 gap-4 border-t py-5 scroll-mt-24">
      <h2 className={heading}>{taskName(battle.task)}</h2>
      <p className={prose} dir="auto">
        {detail.tasks[battle.task]?.input}
      </p>
      <div className={columns}>
        {sides.map((side, i) => (
          <section key={side} className="grid min-w-0 content-start gap-3 rounded-2xl bg-muted/60 p-4">
            <h3 className="font-semibold">{i === 0 ? 'A' : 'B'}</h3>
            <Output text={battle[side]} type={detail.outputType} />
            {reveal && <Provenance evidence={reveal[side]} labels={labels} />}
          </section>
        ))}
      </div>
      {reveal ? (
        <>
          <ExportAnswers detail={detail} task={battle.task} answers={[reveal.left, reveal.right]} />
          {reveal.choice && (
            <p className="font-semibold" role="status">
              {m.benchmark_vote_recorded()} · {choices[reveal.choice]}
            </p>
          )}
          <div className={row + ' ' + help}>
            {votes.map((choice) => (
              <span key={choice}>
                {choices[choice]} · {number(reveal.votes[choice])}
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className={row}>
          {votes.map((choice) =>
            send ? (
              <Button
                key={choice}
                disabled={locked}
                variant="outline"
                className="ui-control"
                onClick={() => send({ kind: 'vote', id: detail.id, battleId: battle.id, choice })}
              >
                {choices[choice]}
              </Button>
            ) : (
              <a
                key={choice}
                className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
                href={websiteSignInHref(href({ id: detail.id }) + '#battle-' + battle.id)}
                aria-description={m.account_sign_in()}
              >
                {choices[choice]}
              </a>
            ),
          )}
        </div>
      )}
      {battle.owned && send && (
        <div>
          <Remove detail={detail} entry={battle} send={send} locked={locked}>
            {sides.map((side, index) => (
              <AnswerSummary
                key={side}
                side={index === 0 ? 'A' : 'B'}
                evidence={reveal?.[side]}
                labels={labels}
                output={battle[side]}
                type={detail.outputType}
              />
            ))}
            <time dateTime={battle.createdAt}>{date(battle.createdAt)}</time>
          </Remove>
        </div>
      )}
    </article>
  );
}
