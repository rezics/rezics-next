import type { BenchmarkDetail } from '@rezics/document/benchmark-tasks';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { useSubjectLabels } from '../subject/public-labels';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import {
  columns,
  heading,
  help,
  link,
  modes,
  modelOptions,
  Multiline,
  outputTypes,
  row,
  Select,
  SubjectField,
  Text,
  value,
  type Providers,
  type Send,
} from './shared';

function formats(method: string): Record<string, string> {
  const all = outputTypes();
  return method === 'arena' || method === 'reported' ? all : { text: all.text, code: all.code };
}

export function Publish({
  subjectId,
  providers,
  send,
  locked,
}: {
  subjectId: string | undefined;
  providers: Providers;
  send: Send;
  locked: boolean;
}) {
  const [mode, setMode] = useState<BenchmarkDetail['mode']>('judgment');
  const [outputType, setOutputType] = useState<BenchmarkDetail['outputType']>('text');
  const [tasks, setTasks] = useState([0]);
  const serial = useRef(1);
  const [dirty, setDirty] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const id = useId();
  const judges = providers.filter((provider) => provider.outputType === 'text');
  const labels = useSubjectLabels([
    ...new Set([...(subjectId ? [subjectId] : []), ...judges.map((judge) => judge.releaseId)]),
  ]);
  const departure = useAuthoringDeparture(dirty || locked, locked, 'publish');
  const judgment = mode === 'judgment';

  function changeMode(value: string) {
    setDirty(true);
    setMode(value as BenchmarkDetail['mode']);
    if (value === 'judgment' || !(outputType in formats(value))) {
      setOutputType('text');
    }
  }

  function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !confirmed) return;
    const data = new FormData(event.currentTarget);
    const read = (name: string) => value(data, name);
    const judge = judges.find(({ releaseId, provider }) => JSON.stringify([releaseId, provider]) === read('judge'));
    send(
      {
        kind: 'publish',
        subjectId: read('subject'),
        title: read('title').trim(),
        version: read('version').trim(),
        category: read('category').trim(),
        mode,
        visibility: read('visibility') === 'private' ? 'private' : 'public',
        outputType: judgment ? 'text' : (read('outputType') as BenchmarkDetail['outputType']),
        ...(!judgment && read('instruction') ? { instruction: read('instruction') } : {}),
        ...(mode === 'reported' ? { metric: read('metric'), lowerIsBetter: read('direction') === 'lower' } : {}),
        ...(mode === 'rubric' && judge
          ? { rubric: read('rubric'), judge: { releaseId: judge.releaseId, provider: judge.provider } }
          : {}),
        tasks: tasks.map((key) => ({
          input: read('input' + key),
          ...(judgment ? { workId: read('work' + key), revision: read('revision' + key) } : {}),
          ...(mode === 'exact' ? { expected: read('expected' + key) } : {}),
        })),
        permissionConfirmed: true,
      },
      departure.release,
    );
  }

  return (
    <form onSubmit={publish} onChange={() => setDirty(true)} className="max-w-3xl">
      <fieldset className="grid min-w-0 gap-6" disabled={locked}>
        <PageHeading>{m.benchmark_publish()}</PageHeading>
        <p className={help}>{m.benchmark_immutable()}</p>
        <div>
          <SubjectField
            label={m.benchmark_subject()}
            name="subject"
            type="rezics:Benchmark"
            disabled={locked}
            {...(subjectId ? { initial: { id: subjectId, label: labels.get(subjectId) ?? subjectId } } : {})}
          />
          <a className={link} href={'/' + getLocale() + '/catalogue/new'} target="_blank" rel="noopener noreferrer">
            {m.catalogue_create_title()}
          </a>
        </div>
        <Text name="title" label={m.collection_review_title()} required maxLength={160} />
        <div className={columns}>
          <Text name="version" label={m.definition_publication_version()} required maxLength={80} />
          <Text name="category" label={m.benchmark_category()} required maxLength={80} />
          <Select
            name="mode"
            label={m.benchmark_method()}
            value={mode}
            options={modes()}
            onValueChange={changeMode}
            disabled={locked}
          />
          <Select
            key={mode === 'arena' ? 'public' : 'choice'}
            name="visibility"
            defaultValue={mode === 'arena' ? 'public' : 'private'}
            disabled={locked}
            onValueChange={() => setDirty(true)}
            label={m.collection_review_visibility()}
            options={
              mode === 'arena'
                ? { public: m.library_visibility_public() }
                : { private: m.library_visibility_private(), public: m.library_visibility_public() }
            }
          />
          {!judgment && (
            <Select
              name="outputType"
              disabled={locked}
              value={outputType}
              onValueChange={(value) => {
                setDirty(true);
                setOutputType(value as BenchmarkDetail['outputType']);
              }}
              label={m.benchmark_output_type()}
              options={formats(mode)}
            />
          )}
        </div>
        {judgment ? (
          <p className={help}>
            {m.benchmark_judgment_help()} {m.benchmark_private_judgment()}
          </p>
        ) : (
          <Multiline name="instruction" label={m.benchmark_instruction()} maxLength={4000} />
        )}
        {mode === 'rubric' && (
          <>
            <Multiline name="rubric" label={m.benchmark_rubric()} required maxLength={4000} />
            {judges.length ? (
              <Select
                label={m.benchmark_judge_model()}
                name="judge"
                required
                disabled={locked}
                onValueChange={() => setDirty(true)}
                options={modelOptions(judges, labels)}
              />
            ) : (
              <p role="alert">{m.benchmark_no_provider()}</p>
            )}
          </>
        )}
        {mode === 'reported' && (
          <div className={columns}>
            <Text name="metric" label={m.benchmark_metric()} maxLength={80} required />
            <Select
              name="direction"
              disabled={locked}
              onValueChange={() => setDirty(true)}
              label={m.benchmark_direction()}
              options={{ higher: m.benchmark_higher(), lower: m.benchmark_lower() }}
            />
          </div>
        )}
        {tasks.map((key, index) => (
          <section key={key} className="grid min-w-0 gap-4 border-t pt-5">
            <div className={row + ' justify-between'}>
              <h2 className={heading}>{m.benchmark_task({ n: String(index + 1) })}</h2>
              {tasks.length > 1 && (
                <Button type="button" variant="outline" onClick={() => setTasks(tasks.filter((id) => id !== key))}>
                  {m.condition_remove()}
                </Button>
              )}
            </div>
            {judgment && (
              <div className={columns}>
                <SubjectField name={'work' + key} label={m.home_question_work()} disabled={locked} />
                <Text name={'revision' + key} required label={m.exact_revision_id()} maxLength={160} />
              </div>
            )}
            <Multiline
              name={'input' + key}
              label={judgment ? m.benchmark_work_content() : m.benchmark_input()}
              required
              rows={6}
              maxLength={100000}
            />
            {mode === 'exact' && (
              <Multiline name={'expected' + key} label={m.benchmark_expected()} required maxLength={16000} />
            )}
          </section>
        ))}
        {tasks.length < 32 && (
          <Button
            type="button"
            variant="outline"
            className="justify-self-start"
            onClick={() => setTasks([...tasks, serial.current++])}
          >
            {m.benchmark_add_task()}
          </Button>
        )}
        <Field orientation="horizontal">
          <Checkbox id={id} checked={confirmed} disabled={locked} onCheckedChange={setConfirmed} />
          <FieldLabel htmlFor={id}>{m.benchmark_permission()}</FieldLabel>
        </Field>
        <Button
          type="submit"
          disabled={locked || !confirmed || (mode === 'rubric' && !judges.length)}
          className="justify-self-start ui-control"
        >
          {m.benchmark_publish()}
        </Button>
      </fieldset>
    </form>
  );
}
