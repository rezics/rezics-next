import { duplicateReleaseIndex } from '@rezics/document/benchmark-reports';
import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { useSubjectLabels } from '../subject/public-labels';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { columns, heading, help, link, Multiline, row, Select, SubjectField, Text, value, type Send } from './shared';

type Props = {
  subjectId: string | undefined;
  releaseId: string | undefined;
  send: Send;
  locked: boolean;
};

export function ReportEditor({ subjectId, releaseId, send, locked }: Props) {
  const labels = useSubjectLabels([...(subjectId ? [subjectId] : []), ...(releaseId ? [releaseId] : [])]);
  const initial = (id?: string) => (id ? { initial: { id, label: labels.get(id) ?? id } } : {});
  const [dirty, setDirty] = useState(false);
  const [keys, setKeys] = useState([0]);
  const [duplicate, setDuplicate] = useState<number>();
  const serial = useRef(1);
  const observations = useRef<HTMLElement>(null);
  function edited() {
    setDirty(true);
    setDuplicate(undefined);
  }
  function editRows(next: number[], target: number) {
    setKeys(next);
    setDuplicate(undefined);
    focusRelease(target);
  }
  function focusRelease(target: number) {
    requestAnimationFrame(() => {
      const row = observations.current?.querySelector<HTMLElement>(`[data-observation="${target}"]`);
      row?.scrollIntoView({ block: 'center' });
      row?.querySelector<HTMLInputElement>('input:not([type=hidden])')?.focus();
    });
  }
  const departure = useAuthoringDeparture(dirty || locked, locked, 'report');
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const form = new FormData(event.currentTarget);
    const field = (name: string) => value(form, name).trim();
    const results = keys.map((key) => ({
      releaseId: field('release' + key),
      score: Number(field('score' + key)),
      ...(field('samples' + key) ? { samples: Number(field('samples' + key)) } : {}),
    }));
    const repeated = duplicateReleaseIndex(results);
    if (repeated >= 0) {
      const key = keys[repeated]!;
      setDuplicate(key);
      focusRelease(key);
      return;
    }
    // Capture the selected names alongside the IDs before the form locks. Only the command goes on the wire.
    const names = new Map([[field('subject'), field('subjectLabel')]]);
    for (const key of keys) names.set(field('release' + key), field('releaseLabel' + key));
    send(
      {
        kind: 'report',
        subjectId: field('subject'),
        visibility: field('visibility') === 'public' ? 'public' : 'private',
        method: field('method'),
        metric: field('metric'),
        unit: field('unit'),
        ...(field('direction') ? { lowerIsBetter: field('direction') === 'lower' } : {}),
        ...(field('conditions') ? { conditions: field('conditions') } : {}),
        ...(field('citation') ? { citation: field('citation') } : {}),
        ...(field('source') ? { source: field('source') } : {}),
        results,
      },
      departure.release,
      names,
    );
  }
  return (
    <form onSubmit={save} onChange={edited} className="min-w-0 max-w-3xl">
      <fieldset disabled={locked} className="grid min-w-0 gap-5">
        <PageHeading>{m.benchmark_add_report()}</PageHeading>
        <div>
          <SubjectField
            label={m.benchmark_subject()}
            type="rezics:Benchmark"
            name="subject"
            labelName="subjectLabel"
            disabled={locked}
            onSelect={() => setDirty(true)}
            {...initial(subjectId)}
          />
          <a className={link} href={'/' + getLocale() + '/catalogue/new'} target="_blank" rel="noopener noreferrer">
            {m.catalogue_create_title()}
          </a>
        </div>
        <Text name="method" label={m.benchmark_report_method()} maxLength={160} required />
        <div className="grid min-w-0 grid-cols-2 items-end gap-4 @2xl:grid-cols-3">
          <Text name="metric" label={m.benchmark_report_metric()} maxLength={80} required />
          <Text name="unit" label={m.correction_unit()} maxLength={40} required />
          <div className="col-span-full @2xl:col-span-1">
            <Select
              name="direction"
              label={m.benchmark_direction()}
              disabled={locked}
              onValueChange={edited}
              options={{
                '': m.benchmark_unspecified(),
                higher: m.benchmark_higher(),
                lower: m.benchmark_lower(),
              }}
            />
          </div>
        </div>
        <Multiline
          name="conditions"
          label={m.benchmark_report_conditions()}
          maxLength={1000}
          rows={2}
          placeholder={m.benchmark_report_conditions_hint()}
        />
        <section ref={observations} className="grid min-w-0 gap-3 border-y py-4">
          <h2 className={heading}>{m.benchmark_report_scores()}</h2>
          {keys.map((key, index) => (
            <div
              key={key}
              data-observation={key}
              className="grid min-w-0 gap-3 @2xl:grid-cols-[2fr_1fr_1fr_auto] @2xl:items-end"
            >
              <SubjectField
                label={m.conversation_release()}
                type="rezics:AIModelRelease"
                name={'release' + key}
                labelName={'releaseLabel' + key}
                disabled={locked}
                onSelect={edited}
                {...initial(key === 0 ? releaseId : undefined)}
              />
              <div className="grid min-w-0 grid-cols-2 items-end gap-3 @2xl:contents">
                <Text
                  name={'score' + key}
                  type="number"
                  required
                  step="any"
                  min={-1e12}
                  max={1e12}
                  label={m.benchmark_score()}
                />
                <Text
                  name={'samples' + key}
                  type="number"
                  min={1}
                  max={2147483647}
                  label={m.benchmark_report_samples()}
                />
              </div>
              {keys.length > 1 && (
                <Button
                  variant="ghost"
                  className="justify-self-start"
                  type="button"
                  onClick={() => {
                    setDirty(true);
                    editRows(
                      keys.filter((k) => k !== key),
                      keys[index + 1] ?? keys[index - 1]!,
                    );
                  }}
                >
                  {m.condition_remove()}
                </Button>
              )}
              {duplicate === key && (
                <p className="col-span-full text-sm text-destructive" role="alert">
                  {m.benchmark_repeat_release()}
                </p>
              )}
            </div>
          ))}
          {keys.length < 8 && (
            <Button
              variant="outline"
              type="button"
              className="justify-self-start"
              onClick={() => {
                const next = serial.current++;
                editRows([...keys, next], next);
              }}
            >
              {m.benchmark_add_score()}
            </Button>
          )}
        </section>
        <div className="grid min-w-0 gap-2">
          <div className={columns + ' items-end'}>
            <Text name="citation" label={m.benchmark_report_citation()} maxLength={500} />
            <Text name="source" label={m.benchmark_source()} type="url" pattern="https://.+" maxLength={2048} />
          </div>
          <p className={help}>{m.benchmark_report_source_help()}</p>
        </div>
        <div className={row + ' items-end'}>
          <div className="min-w-40">
            <Select
              name="visibility"
              label={m.collection_review_visibility()}
              disabled={locked}
              onValueChange={edited}
              options={{ private: m.library_visibility_private(), public: m.library_visibility_public() }}
            />
          </div>
          <Button type="submit" className="ui-control">
            {m.benchmark_save_report()}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
