import { useId, useMemo, useState } from 'react';
import { CornerUpLeft, GitBranch, RotateCcw, SquarePen, Undo2 } from 'lucide-react';
import {
  allows,
  choiceLimits,
  choiceMemoryKey,
  passage,
  trialStop,
  type Condition,
  type TrialAddress,
  type TrialStep,
  type Visit,
} from '@rezics/narrata';
import { useIsMobile } from '@rezics/ui/hooks/use-mobile';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { AtlasChoiceSource } from '../atlas/disclosure';
import { GamebookPassage } from '../narrata/passage';
import { narrataReaderCopy } from '../narrata/reader-copy';
import { choiceCopy } from './narrata-choice-copy';
import { ruleText } from './narrata-rule-text';
import { ReportResult } from './narrata-report-view';
import { reportCopy } from './narrata-report-copy';
import { coverageCopy } from './narrata-coverage-copy';
import { trialCopy } from './narrata-trial-copy';
import { PassageReason } from './narrata-trial-passage';
import type { TrialBook, TrialPlay } from './narrata-trial-session';

export function stepTitle(book: TrialBook, step: TrialStep) {
  return step.optionIds.length
    ? step.optionIds.map((optionId) => book.option(step.occurrenceId, optionId)).join(' · ')
    : narrataReaderCopy(book.binding.locale).detour;
}

export function rememberedOption(book: TrialBook, key: string, within?: string) {
  const address = key.slice(7);
  const id = address.split('/')[0]!;
  const row = book.directory.get(id);
  const title = row ? row.number + '. ' + book.title(id) : book.rows.get(id)?.title;
  const label = book.labels.get(address) ?? shortenIdentifier(address);
  return title && id !== within ? title + ' · ' + label : label;
}

function counterTitle(book: TrialBook, key: string, within?: string) {
  return key.startsWith('picked:')
    ? trialCopy(book.binding.locale).picked + ' · ' + rememberedOption(book, key, within)
    : key;
}

function stateOf(visit?: Visit) {
  return new Map(visit?.counters.map(({ key, value }) => [key, value]));
}

function fieldValue(book: TrialBook, condition: Condition, state: ReadonlyMap<string, number>) {
  const { key } = condition;
  return ruleText(condition, counterTitle(book, key) + ' (' + (state.get(key) ?? 0) + ')');
}

function Simulation({
  play,
  reset,
  editAssumptions,
  pendingAssumptions,
}: Pick<PlayProps, 'play' | 'reset' | 'editAssumptions' | 'pendingAssumptions'>) {
  const { frame, book, visits } = play;
  const copy = trialCopy(book.binding.locale);
  const chapter = frame.chapter;
  const keys = new Set<string>();
  for (const choice of chapter.choices) {
    for (const option of choice.options) {
      for (const condition of [...(option.visibleIf ?? []), ...(option.enabledIf ?? [])]) keys.add(condition.key);
    }
  }
  for (const { variant } of chapter.variants)
    for (const alternative of variant.alternatives) {
      for (const condition of alternative.when) keys.add(condition.key);
    }
  const initial = stateOf(visits[0]);
  return (
    <div className="grid gap-1 border-s-2 border-amber-600 ps-3 text-sm">
      <p>{copy.simulated}</p>
      {!play.steps.length && !!keys.size && (
        <NativeDisclosure label={copy.assumptions}>
          <form
            className="grid gap-2"
            onChange={editAssumptions}
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              reset(Array.from(keys, (key, index) => ({ key, value: Number(form.get(String(index))) })));
            }}
          >
            {Array.from(keys, (key, index) => (
              <label className="flex items-center justify-between gap-2" key={key}>
                <span className="min-w-0 wrap-anywhere">{counterTitle(book, key)}</span>
                <Input
                  type="number"
                  required
                  step={1}
                  name={String(index)}
                  className="w-24 shrink-0"
                  min={key.startsWith('picked:') ? 0 : -choiceLimits.integer}
                  max={key.startsWith('picked:') ? 1 : choiceLimits.integer}
                  defaultValue={initial.get(key) ?? 0}
                />
              </label>
            ))}
            <Button className="ui-control justify-self-start" type="submit">
              {copy.rerun}
            </Button>
          </form>
        </NativeDisclosure>
      )}
      {pendingAssumptions && <p role="status">{copy.applyAssumptions}</p>}
    </div>
  );
}

function StateExplanation({
  play,
  view,
  state,
}: {
  play: TrialPlay;
  view: ReturnType<typeof passage>;
  state: ReadonlyMap<string, number>;
}) {
  const { book, visits } = play;
  const { locale } = book.binding;
  const copy = trialCopy(locale);
  const rules = choiceCopy[locale];
  const current = visits.at(-1)!;
  const previous = stateOf(visits.at(-2));
  const keys = new Set([...state.keys(), ...previous.keys()]);
  const back = current.returns.at(-1);
  const unavailable = view.choice?.options.flatMap((option) => {
    const hidden = !allows(option.visibleIf, state);
    const conditions = hidden ? option.visibleIf : option.enabledIf;
    const failed = conditions?.filter((condition) => !allows([condition], state));
    return failed?.length ? [{ option, hidden, failed }] : [];
  });
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      <h3 className="font-semibold">{copy.state}</h3>
      {keys.size > 0 ? (
        <dl className="grid gap-1.5">
          {Array.from(keys, (key) => {
            const from = previous.get(key) ?? 0;
            const to = state.get(key) ?? 0;
            return (
              <div key={key} className="flex items-baseline justify-between gap-2">
                <dt className="min-w-0 wrap-anywhere">{counterTitle(book, key)}</dt>
                <dd className="shrink-0 font-medium tabular-nums">
                  {from !== to ? <span className="text-muted-foreground">{from} → </span> : null}
                  {to}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : (
        <p className="text-muted-foreground">{copy.initial}</p>
      )}
      {back && (
        <p className="flex items-baseline gap-1 text-muted-foreground">
          <CornerUpLeft aria-hidden className="size-3 shrink-0" />
          <span>
            {copy.back} · {book.title(back.occurrenceId)} · {copy.step} {(back.step ?? 0) + 1}
          </span>
        </p>
      )}
      {unavailable?.map(({ option, hidden, failed }) => (
        <div key={option.id} className="grid gap-0.5 border-s-2 ps-3 wrap-anywhere">
          <p>{option.label}</p>
          <p className="text-muted-foreground">{hidden ? copy.hidden : copy.disabled}</p>
          <p>
            {hidden ? rules.visibleIf : rules.enabledIf} ·{' '}
            {failed.map((rule) => fieldValue(book, rule, state)).join(' · ')}
          </p>
        </div>
      ))}
    </div>
  );
}

function BranchComparison({ play, restoreOriginal }: Pick<PlayProps, 'play' | 'restoreOriginal'>) {
  const { book, branch, visits, steps } = play;
  const destination = useId();
  if (!branch) return null;
  const { original, shared } = branch;
  const copy = trialCopy(book.binding.locale);
  const stop = original.visits.at(-1)!;
  const before = stateOf(stop);
  const now = stateOf(visits.at(-1));
  const differences = [...new Set([...before.keys(), ...now.keys()])].filter(
    (key) => (before.get(key) ?? 0) !== (now.get(key) ?? 0),
  );
  const first = original.steps[shared];
  const other = steps[shared];
  return (
    <div className="grid min-w-0 gap-1.5 border-s-2 border-primary ps-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id={destination} className="min-w-0 wrap-anywhere">
          <span className="text-muted-foreground">
            {copy.original} · {copy.step} {original.steps.length + 1}
          </span>
          <br />
          <bdi className="font-medium">{original.frame.row.title}</bdi>
          {trialStop(original.frame.chapter, stop).kind === 'finished' && ' · ' + copy.finished}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control h-auto max-w-full whitespace-normal"
          aria-describedby={destination}
          onClick={restoreOriginal}
        >
          <Undo2 aria-hidden />
          {copy.restoreOriginal}
        </Button>
      </div>
      <NativeDisclosure key={steps.length} label={copy.compare}>
        <div className="grid min-w-0 gap-2">
          {first && other && (
            <div>
              <p className="font-medium">
                {copy.step} {shared + 1} · {original.book.title(first.occurrenceId)}
              </p>
              <p>
                {copy.original} · <bdi>{stepTitle(original.book, first)}</bdi>
              </p>
              <p>
                {copy.currentPath} · <bdi>{stepTitle(book, other)}</bdi>
              </p>
            </div>
          )}
          {differences.length ? (
            <table className="w-full table-fixed text-start tabular-nums">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="w-2/5 text-start font-medium sm:w-1/2">{copy.state}</th>
                  <th className="text-end font-medium">{copy.original}</th>
                  <th className="text-end font-medium">{copy.currentPath}</th>
                </tr>
              </thead>
              <tbody>
                {differences.map((key) => (
                  <tr key={key} className="border-t">
                    <th scope="row" className="py-1 text-start font-normal">
                      {counterTitle(book, key, first && other ? first.occurrenceId : undefined)}
                    </th>
                    <td className="text-end">{before.get(key) ?? 0}</td>
                    <td className="text-end">{now.get(key) ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>{copy.sameCounters}</p>
          )}
        </div>
      </NativeDisclosure>
    </div>
  );
}

function TrialTrace({ play, jump, rewind }: Pick<PlayProps, 'play' | 'jump' | 'rewind'>) {
  const { book, steps } = play;
  const copy = trialCopy(book.binding.locale);
  const [limit, setLimit] = useState(8);
  if (!steps.length) return null;
  return (
    <div className="grid min-w-0 gap-2 border-t pt-3">
      <h3 className="text-sm font-semibold">
        {copy.trace} · {steps.length}
      </h3>
      <ol className="grid gap-1">
        {steps
          .slice(-limit)
          .reverse()
          .map((item, i) => {
            const at = steps.length - i - 1;
            return (
              <li key={at} className="flex min-w-0 items-start gap-1">
                <button
                  type="button"
                  className="grid min-w-0 flex-1 gap-0.5 rounded py-1 text-start text-sm hover:underline focus-visible:outline-offset-2"
                  title={copy.source}
                  onClick={() => jump({ ...item, ...(item.optionIds[0] && { optionId: item.optionIds[0] }) })}
                >
                  <span className="text-xs wrap-anywhere text-muted-foreground">
                    {at + 1} · {book.title(item.occurrenceId)}
                  </span>
                  <span className="wrap-anywhere">{stepTitle(book, item)}</span>
                </button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="ui-touch-target"
                  title={copy.rewind}
                  aria-label={copy.rewind + ' · ' + (at + 1)}
                  onClick={() => rewind(at)}
                >
                  <RotateCcw aria-hidden />
                </Button>
              </li>
            );
          })}
      </ol>
      {steps.length > limit && (
        <Button className="ui-control" type="button" variant="ghost" onClick={() => setLimit(limit + 12)}>
          {narrataReaderCopy(book.binding.locale).older}
        </Button>
      )}
    </div>
  );
}

type PlayProps = {
  play: TrialPlay;
  busy: boolean;
  changed: boolean;
  pendingAssumptions: boolean;
  editAssumptions: () => void;
  recorded: boolean;
  choose: (ids: string[]) => void;
  jump: (address: TrialAddress) => void;
  rewind: (step: number) => void;
  restoreOriginal: () => void;
  reset: (values: Visit['counters']) => void;
  report: () => void;
  explore: () => void;
  record: () => void;
  replay: () => void;
  inspect: () => void;
};

export function TrialPlayView({
  play,
  busy,
  changed,
  pendingAssumptions,
  editAssumptions,
  recorded,
  choose,
  jump,
  rewind,
  restoreOriginal,
  reset,
  report,
  explore,
  record,
  replay,
  inspect,
}: PlayProps) {
  const phone = useIsMobile();
  const { book, frame, problem, visits, steps, selected, simulation } = play;
  const current = visits.at(-1)!;
  const view = passage(frame.chapter, current);
  const state = stateOf(current);
  const reason = !changed && (
    <PassageReason
      key={frame.row.occurrenceId + '/' + current.position.point}
      play={play}
      view={view}
      pending={pendingAssumptions}
      state={state}
      describe={(condition) => fieldValue(book, condition, state)}
      jump={jump}
    />
  );
  const explanation = (
    <>
      {!phone && reason}
      <StateExplanation play={play} view={view} state={state} />
      <TrialTrace play={play} jump={jump} rewind={rewind} />
    </>
  );
  const { locale } = book.binding;
  const copy = trialCopy(locale);
  const { row } = frame;
  const fork = current.lastFork;
  const recordable = !problem && !simulation && steps.length > 0;
  const recordNote = useId();
  const disclosure = useMemo<AtlasChoiceSource>(
    () => ({
      async read(keys, signal) {
        const picked = new Set<string>();
        for (const { occurrenceId, optionIds } of steps) {
          if (!book.binding.current() || signal.aborted) return new Set<string>();
          for (const id of optionIds) {
            const qualified = choiceMemoryKey(occurrenceId, id);
            if (keys.has(qualified)) picked.add(qualified);
            if (keys.has(id)) picked.add(id);
          }
        }
        return picked;
      },
    }),
    [book, steps],
  );
  if (simulation && changed) return <p role="status">{copy.restartSimulation}</p>;
  return (
    <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(15rem,32%)] md:gap-7">
      <div className="grid min-w-0 content-start gap-4">
        {simulation && (
          <Simulation
            play={play}
            reset={reset}
            editAssumptions={editAssumptions}
            pendingAssumptions={pendingAssumptions}
          />
        )}
        {changed && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p>{copy.frozen}</p>
            <Button type="button" variant="outline" size="sm" className="ui-control-sm" onClick={replay}>
              {copy.replay}
            </Button>
          </div>
        )}
        {play.report && <ReportResult play={play} report={play.report} />}
        {problem && (
          <div role="alert" className="grid gap-1 border-s-2 border-destructive ps-3 text-sm wrap-anywhere">
            <strong>
              {copy.step} {problem.step + 1} · {copy[problem.reason]}
            </strong>
            {problem.optionId && <p>{book.option(problem.occurrenceId, problem.optionId)}</p>}
            {problem.destinationId && (
              <p>
                {choiceCopy[locale].destination} · {book.title(problem.destinationId)}
              </p>
            )}
            <Button type="button" variant="link" className="ui-control-sm w-fit px-0" onClick={() => jump(problem)}>
              {copy.source}
            </Button>
          </div>
        )}
        <div className="grid gap-1">
          <p className="text-sm text-muted-foreground">
            {copy.step} {steps.length + 1}
            {row.language && ' · ' + row.language}
          </p>
          <h2 lang={row.language ?? undefined} className="text-2xl leading-tight font-semibold wrap-anywhere">
            {row.title}
          </h2>
        </div>
        <BranchComparison play={play} restoreOriginal={restoreOriginal} />
        {phone && reason}
        {phone && (
          <NativeDisclosure key={steps.length} label={copy.state + ' · ' + copy.trace + ' ' + steps.length}>
            <div className="grid gap-4 py-3">{explanation}</div>
          </NativeDisclosure>
        )}
        {play.suggestion && (
          <p className="text-sm font-semibold wrap-anywhere">
            {coverageCopy(locale).try} · {choiceCopy[locale].option} {play.suggestion.number} ·{' '}
            {book.option(row.occurrenceId, play.suggestion.id)}
          </p>
        )}
        <GamebookPassage
          document={frame.document}
          locale={locale}
          language={row.language}
          passage={view}
          selection={selected}
          previous={play.previous}
          disclosure={disclosure}
          disabled={busy || pendingAssumptions}
          visitKey={row.occurrenceId + '/' + steps.length + (play.branch ? '/branch' : '')}
          onChoose={choose}
        />
        {!simulation && (
          <div className="flex flex-wrap gap-2">
            {!changed && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control h-auto max-w-full whitespace-normal"
                onClick={explore}
              >
                {coverageCopy(locale).title}
              </Button>
            )}
            {fork !== undefined && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ui-control h-auto max-w-full justify-self-start whitespace-normal"
                onClick={() => rewind(fork)}
              >
                <GitBranch aria-hidden />
                {copy.tryAnother} · {copy.step} {fork + 1}
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1 border-t pt-2">
          {recordable && (
            <p id={recordNote} className="w-full text-sm text-muted-foreground">
              {copy.replayWindow}
            </p>
          )}
          {!problem && view.choice && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              onClick={() => jump({ occurrenceId: row.occurrenceId, choicePointId: view.choice!.choicePointId })}
            >
              <SquarePen aria-hidden />
              {copy.source}
            </Button>
          )}
          {recordable && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm h-auto max-w-full whitespace-normal wrap-anywhere"
              aria-describedby={recordNote}
              focusableWhenDisabled
              disabled={recorded}
              onClick={record}
            >
              <span aria-live="polite">{recorded ? copy.captured : copy.record}</span>
            </Button>
          )}
          {!simulation && (!problem || play.attempted) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm h-auto max-w-full whitespace-normal wrap-anywhere"
              onClick={report}
            >
              {reportCopy(locale).save}
            </Button>
          )}
          <Button
            className="ui-control-sm h-auto max-w-full whitespace-normal wrap-anywhere"
            type="button"
            variant="ghost"
            size="sm"
            aria-describedby={recordable ? recordNote : undefined}
            onClick={inspect}
          >
            {recordable && !recorded ? copy.recordAndInspect : copy.openInspector}
          </Button>
        </div>
      </div>
      {!phone && <aside className="grid min-w-0 content-start gap-4 border-s ps-5">{explanation}</aside>}
    </div>
  );
}
