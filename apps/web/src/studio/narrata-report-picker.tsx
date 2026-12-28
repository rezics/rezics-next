import { useEffect, useId, useRef, useState } from 'react';
import { CircleCheck, ListChecks, Play, TriangleAlert } from 'lucide-react';
import { replayTrial, saveLimits, type TrialProblem } from '@rezics/narrata';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { DraftIssue } from './narrata-draft';
import { changedSource, readReport, type PlaytestReport } from './narrata-report';
import { reportCopy } from './narrata-report-copy';
import { ReportSteps } from './narrata-report-view';
import { trialCopy } from './narrata-trial-copy';
import type { TrialBinding, TrialBook } from './narrata-trial-session';

// Four worst-case files fit the 512 recorded moves available in one inspection.
const maxReports = 4;
type ReportFile = { id: number; name: string; data: Awaited<ReturnType<typeof readReport>> };
type Result = { problem: TrialProblem | undefined; playable: boolean };
export type ReportList = {
  files: ReportFile[];
  checked?: { binding: TrialBinding; results: Map<number, Result> };
};

// Share only the admitted source and this command's program reads. Each input starts a new visit.
async function checkReports(book: TrialBook, files: ReportFile[], signal: AbortSignal) {
  const { read, seen } = book.programs(signal);
  const results = new Map<number, Result>();
  for (const { id, data } of files) {
    if (typeof data === 'string') continue;
    const { problem } = await replayTrial(read, data.route);
    results.set(id, { problem, playable: seen.has(data.route.entry) });
  }
  signal.throwIfAborted();
  if (!book.binding.current()) throw new DraftIssue('retired');
  return { binding: book.binding, results };
}

type Props = {
  binding: TrialBinding;
  list: ReportList;
  update: (list: ReportList) => void;
  run: (work: (signal: AbortSignal) => Promise<void>) => void;
  fresh: (signal: AbortSignal) => Promise<TrialBook>;
  replay: (report: PlaytestReport) => void;
  close: () => void;
};

export function ReportPicker({ binding, list, update, run, fresh, replay, close }: Props) {
  const { locale } = binding;
  const copy = reportCopy(locale);
  const trial = trialCopy(locale);
  const [full, setFull] = useState(false);
  const { files, checked } = list;
  const label = useId();
  const action = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // The fieldset disables controls during private reads. Restore a useful tab position.
    if (document.activeElement !== document.body) return;
    const target = action.current && !action.current.disabled ? action.current : input.current;
    target?.focus({ preventScroll: true });
  }, [list]);
  const multiple = files.length > 1;
  const limit =
    copy.limit + ' · ' + trial.step + ' × ' + saveLimits.trialVisits + ' · ' + saveLimits.trialBytes / 1024 + ' KiB';
  const prior = checked?.binding;
  const stale =
    prior &&
    (prior.local.body !== binding.local.body ||
      prior.outline.revision !== binding.outline.revision ||
      prior.local.exact.revisionId !== binding.local.exact.revisionId);
  function add(picker: HTMLInputElement) {
    if (!picker.files?.length) return;
    if (picker.files.length + files.length > maxReports) {
      picker.value = '';
      setFull(true);
      return;
    }
    const chosen = Array.from(picker.files);
    picker.value = '';
    setFull(false);
    run(async (signal) => {
      const next = [...files];
      for (const file of chosen) {
        const data = await readReport(file, binding);
        signal.throwIfAborted();
        next.push({ id: (next.at(-1)?.id ?? 0) + 1, name: file.name.slice(0, 255), data });
      }
      if (!binding.current()) throw new DraftIssue('retired');
      update({ files: next });
    });
  }
  function check() {
    run(async (signal) => {
      const next = await checkReports(await fresh(signal), files, signal);
      update({ files, checked: next });
    });
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      {files.length < maxReports && (
        <label className="grid min-w-0 gap-2">
          {files.length ? copy.add + ' · ' + files.length + '/' + maxReports : copy.load}
          <Input
            ref={input}
            type="file"
            multiple
            className="ui-control min-w-0"
            accept=".json,application/json"
            onChange={(event) => add(event.currentTarget)}
          />
        </label>
      )}
      {full && (
        <p role="alert" className="text-destructive">
          {copy.full}
        </p>
      )}
      {!files.length && <p className="text-muted-foreground">{limit}</p>}
      {multiple && (
        <>
          <p className="text-muted-foreground">{copy.keep}</p>
          {stale && (
            <p role="status" className="border-s-2 border-amber-600 ps-3">
              {copy.stale}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              disabled={!files.some((f) => typeof f.data === 'object')}
              ref={action}
              onClick={check}
            >
              <ListChecks aria-hidden />
              {checked ? copy.recheck : copy.check}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              onClick={() => {
                setFull(false);
                update({ files: [] });
              }}
            >
              {copy.clear}
            </Button>
          </div>
        </>
      )}
      <ol className="min-w-0 divide-y" aria-live="polite">
        {files.map(({ id, name, data }, i) => {
          const result = checked?.results.get(id);
          const problem = result?.problem;
          const report = typeof data === 'object' ? data : undefined;
          const details = report && <ReportSteps report={report} locale={locale} book={undefined} />;
          return (
            <li
              key={id}
              className={
                'grid min-w-0 items-start gap-2 py-3 wrap-anywhere md:gap-4 ' +
                (multiple ? 'md:grid-cols-[1fr_auto]' : 'md:grid-cols-2 md:grid-rows-[auto_1fr]')
              }
            >
              <div className="grid min-w-0 gap-2">
                <h2 id={label + id} className="font-medium">
                  {i + 1} · <bdi>{name}</bdi>
                </h2>
                {typeof data === 'string' && (
                  <p className="text-destructive">{data === 'limit' ? limit : copy[data]}</p>
                )}
                {report && (
                  <>
                    {result && (
                      <div className="flex items-start gap-2 font-medium">
                        {problem ? (
                          <>
                            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-600" />
                            {trial.step} {problem.step + 1} · {trial[problem.reason]}
                          </>
                        ) : (
                          <>
                            <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
                            {report.route.stop ? copy.match : copy.reached}
                          </>
                        )}
                      </div>
                    )}
                    {changedSource(report, binding) && <p className="text-muted-foreground">{copy.changed}</p>}
                    {report.note && (
                      <blockquote className="border-s-2 ps-3 whitespace-pre-wrap" dir="auto">
                        {report.note}
                      </blockquote>
                    )}
                    {multiple && (
                      <NativeDisclosure label={trial.trace + ' · ' + report.route.steps.length}>
                        {details}
                      </NativeDisclosure>
                    )}
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {report && (!multiple || result?.playable) && (
                  <Button
                    type="button"
                    variant={multiple ? 'outline' : 'default'}
                    className="ui-control"
                    disabled={!!stale}
                    aria-describedby={label + id}
                    data-report={id}
                    onClick={() => replay(report)}
                  >
                    <Play aria-hidden />
                    {trial.rerun}
                  </Button>
                )}
                <Button
                  type="button"
                  aria-describedby={label + id}
                  variant="ghost"
                  className="ui-control"
                  onClick={() => {
                    setFull(false);
                    update({ files: files.filter((file) => file.id !== id) });
                  }}
                >
                  {copy.remove}
                </Button>
                {!multiple && (
                  <Button type="button" variant="outline" className="ui-control" onClick={close}>
                    {m.action_cancel({}, { locale })}
                  </Button>
                )}
              </div>
              {!multiple && details && (
                <div className="min-w-0 md:col-start-2 md:row-span-2 md:row-start-1">{details}</div>
              )}
            </li>
          );
        })}
      </ol>
      {!files.length && (
        <Button type="button" variant="outline" className="ui-control w-fit" onClick={close}>
          {m.action_cancel({}, { locale })}
        </Button>
      )}
    </div>
  );
}
