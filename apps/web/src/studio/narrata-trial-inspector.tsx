import { Menu } from '@rezics/ui/menu';
import { useEffect, useRef, useState } from 'react';
import {
  sampleTrials,
  type TrialAddress,
  type TrialReason,
  type TrialReport,
  type TrialResult,
  type TrialRoute,
} from '@rezics/narrata';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Play, Trash2 } from 'lucide-react';
import { coverageCopy } from './narrata-coverage-copy';
import { trialCopy } from './narrata-trial-copy';
import { ChapterMap } from './narrata-trial-map';
import type { CapturedRoute } from './narrata-trial-panel';
import type { TrialBook, TrialFrame } from './narrata-trial-session';
import { stepTitle } from './narrata-trial-view';

export type Inspection = { book: TrialBook; frame: TrialFrame; first: string };
export type InspectorProps = {
  inspection: Inspection;
  saved: CapturedRoute[];
  run: (work: (signal: AbortSignal) => Promise<void>) => void;
  jump: (address: TrialAddress & { reason?: TrialReason }) => void;
  replay: (route: TrialRoute) => void;
  forget: (key: string) => void;
  setEntry: (first: string) => void;
  start: () => void;
  audit: () => void;
  explore: () => void;
  resume: (() => void) | undefined;
};

function RouteResult({
  result,
  props,
  title,
  remove,
}: {
  result: Pick<TrialResult, 'route'> & Partial<TrialResult>;
  props: InspectorProps;
  title: string;
  remove?: () => void;
}) {
  const {
    inspection: { book },
    jump,
    replay,
  } = props;
  const { route, problem, status, visits } = result;
  const copy = trialCopy(book.binding.locale);
  const last = visits?.at(-1)?.position.occurrenceId;
  return (
    <li className="grid min-w-0 gap-1 py-1">
      <div className="flex items-start gap-1">
        <Menu
          title={title}
          trigger={
            <Button
              type="button"
              variant="ghost"
              className="ui-control h-auto min-w-0 flex-1 justify-start text-start whitespace-normal wrap-anywhere"
            >
              {title}
            </Button>
          }
          content={(close) => (
            <div className="grid gap-2">
              <ol className="grid max-h-56 gap-1 overflow-y-auto">
                {route.steps.map((step, i) => (
                  <li key={i}>
                    <button
                      className="ui-touch-target rounded text-start wrap-anywhere hover:underline"
                      type="button"
                      onClick={() => {
                        close();
                        jump({ ...step, ...(step.optionIds[0] && { optionId: step.optionIds[0] }) });
                      }}
                    >
                      {i + 1}. {book.title(step.occurrenceId)} · {stepTitle(book, step)}
                    </button>
                  </li>
                ))}
              </ol>
              <NativeDisclosure label={copy.coordinates}>
                <pre className="max-h-52 overflow-y-auto text-xs whitespace-pre-wrap">
                  {JSON.stringify({ route, problem }, null, 2)}
                </pre>
              </NativeDisclosure>
            </div>
          )}
        />
        <Button type="button" className="ui-control-sm" size="sm" variant="outline" onClick={() => replay(route)}>
          {copy.rerun}
        </Button>
        {remove && (
          <Button
            type="button"
            className="ui-touch-target"
            size="icon-sm"
            variant="ghost"
            aria-label={copy.remove + ' · ' + title}
            title={copy.remove}
            onClick={remove}
          >
            <Trash2 aria-hidden />
          </Button>
        )}
      </div>
      {problem ? (
        <button
          type="button"
          className="ui-touch-target rounded text-start wrap-anywhere hover:underline"
          onClick={() => jump(problem)}
        >
          {copy.step} {problem.step + 1} · {copy[problem.reason]} · {book.title(problem.occurrenceId)}
          {problem.optionId && ' · ' + book.option(problem.occurrenceId, problem.optionId)}
        </button>
      ) : status && last ? (
        <p className="text-muted-foreground">
          {status === 'open' ? copy.open : copy.finished} · {book.title(last)}
        </p>
      ) : null}
    </li>
  );
}

function Report({ report, props }: { report: TrialReport; props: InspectorProps }) {
  const {
    inspection: { book },
    jump,
  } = props;
  const copy = trialCopy(book.binding.locale);
  const summary = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      summary.current?.focus({ preventScroll: true });
      summary.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [report]);
  const decisions = new Set(report.coverage.map(({ occurrenceId, choicePointId }) => occurrenceId + choicePointId));
  return (
    <div className="grid min-w-0 gap-2 border-t pt-3">
      <h3 ref={summary} tabIndex={-1} className="font-semibold">
        {copy.observed}
      </h3>
      <p role="status">
        {copy.coverage} · {report.coverage.filter((item) => item.selected).length}/{report.coverage.length}
      </p>
      <p className="text-muted-foreground">
        {copy.trace} · {decisions.size} · {copy.step} · {report.explored}
        {report.truncated && ' · ' + copy.incomplete}
      </p>
      <ul className="max-h-56 overflow-y-auto">
        {report.warnings.map((problem, i) => (
          <li key={i}>
            <button
              type="button"
              className="ui-touch-target rounded text-start wrap-anywhere hover:underline"
              onClick={() => jump(problem)}
            >
              {book.title(problem.occurrenceId)} · {problem.reason === 'loop' ? copy.noExit : copy[problem.reason]}
            </button>
          </li>
        ))}
        {report.coverage
          .filter((item) => !item.available)
          .map((item) => (
            <li key={item.occurrenceId + item.optionId}>
              <button
                type="button"
                className="ui-touch-target rounded text-start wrap-anywhere hover:underline"
                onClick={() => jump(item)}
              >
                {copy.unseen} · {book.title(item.occurrenceId)} · {book.option(item.occurrenceId, item.optionId!)}
              </button>
            </li>
          ))}
      </ul>
      <ol className="grid min-w-0 divide-y">
        {report.samples.map((result, i) => {
          const { steps } = result.route;
          const title =
            steps
              .slice(0, 2)
              .map((step) => stepTitle(book, step))
              .join(' → ') || book.title(result.route.entry);
          return (
            <RouteResult key={i} props={props} result={result} title={i + 1 + '. ' + title + ' · ' + steps.length} />
          );
        })}
      </ol>
    </div>
  );
}

export function TrialInspector(props: InspectorProps) {
  const {
    inspection: { book, first },
    saved,
    run,
    start,
    resume,
  } = props;
  const copy = trialCopy(book.binding.locale);
  const [report, setReport] = useState<TrialReport>();
  function sample() {
    run(async (signal) => {
      const { read } = book.programs(signal);
      const report = await sampleTrials(
        read,
        first,
        saved.map(({ route }) => route),
      );
      signal.throwIfAborted();
      setReport(report);
    });
  }
  return (
    <div className="grid min-w-0 gap-4 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <p className="grow">
          {copy.opening} · <strong>{book.title(first)}</strong>
        </p>
        <Button type="button" className="ui-control" variant="outline" onClick={props.explore}>
          {coverageCopy(book.binding.locale).title}
        </Button>
        <Button type="button" className="ui-control" variant="outline" onClick={props.audit}>
          {copy.audit}
        </Button>
        {resume && (
          <Button type="button" className="ui-control" variant="outline" onClick={resume}>
            {copy.resume}
          </Button>
        )}
        <Button type="button" className="ui-control" onClick={start}>
          <Play aria-hidden />
          {copy.play}
        </Button>
      </div>
      {saved.length > 0 && (
        <NativeDisclosure open label={copy.recorded + ' · ' + saved.length}>
          <p className="text-muted-foreground">{copy.replayWindow}</p>
          <ol className="mt-2 grid min-w-0 divide-y">
            {saved.map((item, i) => (
              <RouteResult
                key={item.key}
                result={report?.recorded[i] ?? item}
                props={props}
                title={i + 1 + '. ' + item.title + ' · ' + item.route.steps.length}
                remove={() => {
                  setReport(undefined);
                  props.forget(item.key);
                }}
              />
            ))}
          </ol>
        </NativeDisclosure>
      )}
      <ChapterMap
        {...props}
        setEntry={(id) => {
          setReport(undefined);
          props.setEntry(id);
        }}
      />
      <div className="grid min-w-0 gap-2 border-t pt-3">
        <Button type="button" variant="outline" className="ui-control w-fit" onClick={sample}>
          {copy.sample}
        </Button>
        <p className="text-muted-foreground">{copy.budget}</p>
      </div>
      {report && <Report report={report} props={props} />}
    </div>
  );
}
