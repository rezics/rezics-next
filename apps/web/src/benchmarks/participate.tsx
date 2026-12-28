import type { BenchmarkAnswer, BenchmarkDetail } from '@rezics/document/benchmark-tasks';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { Labels } from '../subject/public-labels';
import {
  columns,
  heading,
  help,
  Multiline,
  modelOptions,
  targetKey,
  row,
  Select,
  SubjectField,
  Text,
  value,
  type Providers,
  type Send,
} from './shared';

function settings(form: FormData, prefix: string) {
  const temperature = value(form, prefix + 'temperature');
  const maxTokens = value(form, prefix + 'maxTokens');
  if (!temperature && !maxTokens) return {};
  return {
    settings: {
      ...(temperature ? { temperature: Number(temperature) } : {}),
      ...(maxTokens ? { maxTokens: Number(maxTokens) } : {}),
    },
  };
}

function answer(form: FormData, prefix: string): BenchmarkAnswer {
  const read = (field: string) => value(form, prefix + field);
  return {
    releaseId: read('release'),
    provider: read('provider').trim(),
    output: read('output'),
    ...settings(form, prefix),
    ...(read('source') ? { source: read('source') } : {}),
    ...(read('inputTokens') ? { inputTokens: Number(read('inputTokens')) } : {}),
    ...(read('outputTokens') ? { outputTokens: Number(read('outputTokens')) } : {}),
    ...(read('duration') ? { durationMs: Number(read('duration')) } : {}),
    ...(read('cost') ? { costUsd: Number(read('cost')) } : {}),
  };
}

function Model({
  initial,
  detail,
  prefix,
  options,
  locked,
}: {
  detail: BenchmarkDetail;
  initial?: { id: string; label: string } | undefined;
  prefix: string;
  options: Record<string, string> | null;
  locked: boolean;
}) {
  const media = detail.outputType === 'image' || detail.outputType === 'video';
  return (
    <div className="grid min-w-0 content-start gap-4">
      {detail.mode === 'arena' && <h3 className="text-base font-semibold">{prefix}</h3>}
      {options ? (
        <Select
          name={prefix}
          label={m.conversation_release()}
          required
          disabled={locked}
          options={options}
          defaultValue=""
        />
      ) : (
        <>
          <SubjectField
            {...(initial && { initial })}
            name={prefix + 'release'}
            label={m.conversation_release()}
            type="rezics:AIModelRelease"
            disabled={locked}
          />
          <Text name={prefix + 'provider'} label={m.benchmark_provider()} required maxLength={100} />
          {media ? (
            <Text
              name={prefix + 'output'}
              type="url"
              pattern="https://.+"
              label={m.benchmark_media_url()}
              required
              maxLength={16000}
            />
          ) : (
            <Multiline name={prefix + 'output'} label={m.benchmark_output()} rows={5} required maxLength={16000} />
          )}
          {detail.mode === 'judgment' && <p className={help}>{m.benchmark_prediction_help()}</p>}
          <Text
            name={prefix + 'source'}
            type="url"
            pattern="https://.+"
            label={m.benchmark_source()}
            maxLength={2048}
          />
        </>
      )}
      {(!media || !options) && (
        <NativeDisclosure label={m.benchmark_settings()}>
          <div className={columns}>
            <Text
              name={prefix + 'temperature'}
              label={m.benchmark_temperature()}
              type="number"
              min={0}
              max={2}
              step="any"
            />
            <Text name={prefix + 'maxTokens'} label={m.benchmark_max_tokens()} type="number" min={1} max={4096} />
            {!options && (
              <>
                <Text
                  name={prefix + 'duration'}
                  label={m.benchmark_duration()}
                  type="number"
                  min={0}
                  max={2147483647}
                />
                <Text name={prefix + 'cost'} label={m.benchmark_cost()} type="number" min={0} max={1e9} step="any" />
                <Text
                  name={prefix + 'inputTokens'}
                  label={m.benchmark_input_tokens()}
                  type="number"
                  min={0}
                  max={2147483647}
                />
                <Text
                  name={prefix + 'outputTokens'}
                  label={m.benchmark_output_tokens()}
                  type="number"
                  min={0}
                  max={2147483647}
                />
              </>
            )}
          </div>
        </NativeDisclosure>
      )}
    </div>
  );
}

export function Participate({
  releaseId,
  intent,
  detail,
  task,
  providers,
  labels,
  send,
  locked,
}: {
  detail: BenchmarkDetail;
  task: number;
  releaseId: string | undefined;
  intent: 'run' | 'submit' | undefined;
  providers: Providers;
  labels: Labels;
  send: Send;
  locked: boolean;
}) {
  const available = providers.filter((provider) => provider.outputType === detail.outputType);
  const [action, setAction] = useState(
    intent === 'submit' && detail.mode !== 'rubric'
      ? 'submit'
      : intent === 'run' && detail.mode !== 'reported'
        ? 'run'
        : detail.mode === 'arena' && available.length >= 2
          ? 'match'
          : detail.mode === 'reported' || (!available.length && detail.mode !== 'rubric')
            ? 'submit'
            : 'run',
  );
  const [revision, setRevision] = useState(0);
  const run = action === 'run';
  const pair = detail.mode === 'arena';
  const match = action === 'match';
  const canChoose = detail.mode !== 'rubric' && detail.mode !== 'reported';
  const options = run
    ? {
        '': m.benchmark_choose(),
        ...modelOptions(available, labels),
      }
    : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const form = new FormData(event.currentTarget);
    const id = detail.id;
    function target(prefix: string) {
      const { releaseId, provider } = available.find((item) => targetKey(item) === value(form, prefix))!;
      return { releaseId, provider, ...settings(form, prefix) };
    }
    const reset = () => setRevision((n) => n + 1);
    if (match) send({ kind: 'match', id, task });
    else if (run) send({ kind: 'run', id, task, target: target('A'), ...(pair ? { opponent: target('B') } : {}) });
    else if (pair) send({ kind: 'pair', id, task, left: answer(form, 'A'), right: answer(form, 'B') }, reset);
    else
      send(
        {
          kind: 'submit',
          id,
          task,
          answer: answer(form, 'A'),
          ...(detail.mode === 'reported' ? { score: Number(value(form, 'score')) } : {}),
        },
        reset,
      );
  }

  return (
    <section className="grid min-w-0 gap-4 border-t pt-5">
      <div className={row}>
        {!canChoose && <h2 className={heading}>{m.benchmark_participate()}</h2>}
        {canChoose && (
          <div className="min-w-0">
            <Select
              label={m.benchmark_action()}
              value={action}
              onValueChange={setAction}
              disabled={locked}
              options={{
                ...(pair && available.length >= 2 ? { match: m.benchmark_match() } : {}),
                run: m.benchmark_run(),
                submit: m.benchmark_submit(),
              }}
            />
          </div>
        )}
      </div>
      {(run || match) && available.length < (pair ? 2 : 1) ? (
        <p className={help}>{m.benchmark_no_provider()}</p>
      ) : (
        <form onSubmit={submit} key={action + revision}>
          <fieldset className="grid min-w-0 gap-4" disabled={locked}>
            <p className={help}>
              {run || match ? (
                <>
                  {m.benchmark_share()} {m.benchmark_usage_sponsor()}
                </>
              ) : (
                m.benchmark_declared_help()
              )}
            </p>
            {pair && !match && <p className={help}>{m.benchmark_distinct()}</p>}
            {match ? (
              <p>{m.benchmark_blind()}</p>
            ) : (
              <div className={pair ? columns : 'max-w-xl'}>
                <Model
                  initial={releaseId ? { id: releaseId, label: labels.get(releaseId) ?? releaseId } : undefined}
                  detail={detail}
                  prefix="A"
                  options={options}
                  locked={locked}
                />
                {pair && <Model detail={detail} prefix="B" options={options} locked={locked} />}
              </div>
            )}
            {detail.mode === 'reported' && (
              <Text
                name="score"
                type="number"
                label={detail.metric ?? m.benchmark_score()}
                min={-1e12}
                max={1e12}
                step="any"
                required
              />
            )}
            <Button className="justify-self-start ui-control" type="submit" disabled={locked}>
              {match ? m.benchmark_match() : run ? m.benchmark_run() : m.benchmark_submit()}
            </Button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
