import { Menu } from '@rezics/ui/menu';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ComparedText, comparePassages } from '../studio/manuscript-text-diff';
import type { ArchiveAnswer, ArchivePick, PickedTurn } from './archive-answer';
import { pickLabel, pickNumber } from './archive-picks';
import { help, row } from './common';
import { ImportWarnings } from './import-review';

type Props = {
  answers: [ArchiveAnswer, ArchiveAnswer];
  picks: ArchivePick[];
  warnings: string[];
  disabled: boolean;
  back: () => void;
  returnTo: (pick: ArchivePick) => void;
  review: (index: number, turns: number[]) => void;
};

const columns = 'grid min-w-0 gap-4 sm:grid-cols-2 sm:gap-8';
const pathLabel = (turns: number[]) => turns.map((turn) => '#' + (turn + 1)).join(' → ');

// A gap is identified by how much common text precedes it. Pairing by
// ordinal would line up a deletion with an unrelated later insertion.
function differences(answers: Props['answers']) {
  const [a, b] = answers;
  const same = a.text === b.text;
  const passages = comparePassages(a.text, b.text, getLocale());
  const runs = [passages.before, passages.after];
  const gaps = new Map<number, { text: string; mark: number }[]>();
  if (!same && !passages.limited)
    runs.forEach((side, i) => {
      let offset = 0;
      let mark = 0;
      for (const run of side) {
        if (!run.changed) offset += run.text.length;
        else {
          const pair = gaps.get(offset) ?? [
            { text: '', mark: -1 },
            { text: '', mark: -1 },
          ];
          pair[i] = { text: run.text, mark: mark++ };
          gaps.set(offset, pair);
        }
      }
    });
  return { same, runs, changes: [...gaps.entries()].sort(([x], [y]) => x - y).map(([, pair]) => pair) };
}

// Scroll the two readings independently. Moving the document would hide
// the controls or the opposite reading, especially when the columns stack.
function AnswerBody({ runs, mark }: { runs: ReturnType<typeof comparePassages>['before']; mark: number | undefined }) {
  const area = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = area.current;
    if (!box || mark === undefined || mark < 0 || box.scrollHeight <= box.clientHeight) return;
    const target = box.querySelectorAll('mark')[mark];
    if (target)
      box.scrollTop += target.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
  }, [mark]);
  return (
    <div ref={area} className="max-h-[45dvh] min-w-0 overflow-y-auto">
      <ComparedText runs={runs} />
    </div>
  );
}

function Evidence({ turn }: { turn: NonNullable<ArchiveAnswer['prompt']> }) {
  return (
    <>
      {turn.omitted && (
        <p className={help}>
          {m.editor_behavior_spoiler()} · {m.conversation_txt_omitted()}
        </p>
      )}
      {!!turn.attachments.length && (
        <NativeDisclosure label={m.conversation_attachments() + ' · ' + turn.attachments.length}>
          <ul className="text-sm">
            {turn.attachments.map((title, i) => (
              <li key={i}>
                <bdi>{title}</bdi>
              </li>
            ))}
          </ul>
        </NativeDisclosure>
      )}
      {!!turn.references && (
        <p className={help}>
          {m.conversation_sources()} · {turn.references}
        </p>
      )}
    </>
  );
}

export function ArchiveComparison({ answers, picks, warnings, disabled, back, returnTo, review }: Props) {
  return (
    <div className="grid min-w-0 gap-4">
      <header className={row + ' justify-between'}>
        <h2 data-import-status tabIndex={-1} className="scroll-mt-24 text-lg font-semibold outline-none">
          {m.conversation_compare()}
        </h2>
        <Button type="button" variant="outline" onClick={back}>
          {disabled ? m.action_cancel() : m.contribute_back()}
        </Button>
      </header>
      <ComparisonReadings
        answers={answers}
        picks={picks}
        actions={(pick, answer) => {
          const { prompt, turn } = answer;
          const reviewButton = (turns: number[]) => {
            const label = m.conversation_compare_review({ turns: turns.map((n) => '#' + (n + 1)).join(' + ') });
            return (
              <Button
                type="button"
                aria-label={label + ' · ' + pickLabel(pick)}
                disabled={disabled}
                className="ui-control shrink"
                variant={turns.length === 1 ? 'default' : 'outline'}
                onClick={() => review(pick.index, turns)}
              >
                {label}
              </Button>
            );
          };
          return (
            <>
              <div className="flex flex-wrap gap-2">
                {reviewButton([turn])}
                {prompt && reviewButton([prompt.turn, turn])}
              </div>
              <Button
                type="button"
                variant="ghost"
                className="ui-control justify-self-start"
                disabled={disabled}
                onClick={() => returnTo(pick)}
              >
                {m.conversation_pair_return()} · #{pick.index + 1}
              </Button>
              <ImportWarnings warnings={[]} item={answer} />
            </>
          );
        }}
      />
      <ImportWarnings warnings={warnings} />
      <p className={help}>{m.conversation_pair_keep()}</p>
    </div>
  );
}

export function ComparisonReadings<T extends PickedTurn, A extends ArchiveAnswer>({
  answers,
  picks,
  details,
  actions,
}: {
  answers: [A, A];
  picks: T[];
  details?: (pick: T, answer: A) => ReactNode;
  actions: (pick: T, answer: A) => ReactNode;
}) {
  const { same, runs, changes } = useMemo(() => differences(answers), [answers]);
  const [change, jump] = useState(0);
  const prompts = answers.map((answer) => answer.prompt?.text);
  return (
    <>
      <div className="grid min-w-0 gap-2 rounded-xl bg-muted/60 p-3">
        <div className={row + ' justify-between'}>
          <p className="text-sm font-medium">
            {same
              ? m.conversation_pair_same()
              : changes.length
                ? m.conversation_pair_change({ n: String(change + 1), total: String(changes.length) })
                : m.conversation_pair_large()}
          </p>
          {changes.length > 1 && (
            <div className="flex gap-1">
              <Button
                type="button"
                className="ui-touch-target"
                variant="outline"
                size="icon"
                aria-label={m.search_window_previous()}
                focusableWhenDisabled
                disabled={!change}
                onClick={() => jump(change - 1)}
              >
                <ChevronLeft aria-hidden className="rtl:rotate-180" />
              </Button>
              <Button
                type="button"
                className="ui-touch-target"
                variant="outline"
                size="icon"
                aria-label={m.search_window_next()}
                focusableWhenDisabled
                disabled={change + 1 === changes.length}
                onClick={() => jump(change + 1)}
              >
                <ChevronRight aria-hidden className="rtl:rotate-180" />
              </Button>
            </div>
          )}
        </div>
        {changes[change] && (
          <div className={columns} role="status">
            {changes[change].map(({ text }, i) => (
              <div key={i} className="min-w-0 text-sm">
                <span className={help}>{pickLabel(picks[i]!)} · </span>
                <bdi className="font-semibold whitespace-pre-wrap">
                  {text ? text.trim() || JSON.stringify(text) : '—'}
                </bdi>
              </div>
            ))}
          </div>
        )}
        {prompts[0] && prompts[1] && prompts[0] !== prompts[1] && (
          <p className="text-sm">{m.conversation_pair_different()}</p>
        )}
      </div>
      <div className={columns + ' divide-y sm:divide-x sm:divide-y-0'}>
        {answers.map((answer, i) => {
          const pick = picks[i]!;
          const { prompt, model, provenance, path, turn } = answer;
          return (
            <section
              key={pickNumber(pick)}
              aria-label={pickLabel(pick)}
              className="grid min-w-0 content-start gap-3 first:pb-4 sm:first:pe-4"
            >
              <header className="grid min-w-0 gap-1">
                <h3 className="font-semibold">
                  {pickNumber(pick)} · <bdi>{answer.title}</bdi>
                </h3>
                {details?.(pick, answer)}
                <p className={help}>
                  {answer.source && (
                    <>
                      <bdi>{answer.source}</bdi> ·{' '}
                    </>
                  )}
                  {answer.date ? (
                    <time dateTime={answer.date}>
                      {new Date(answer.date).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                  ) : (
                    m.rwcreatedate_unknown()
                  )}
                  {answer.edited && ' · ' + m.conversation_edited()}
                  {answer.excerpt && ' · ' + m.conversation_excerpt()}
                </p>
                <div className="text-sm">
                  {answer.current === undefined
                    ? m.conversation_branch()
                    : answer.current
                      ? m.conversation_archive_current()
                      : m.conversation_archive_other()}{' '}
                  ·{' '}
                  {path.length <= 6 ? (
                    <bdi>{pathLabel(path)}</bdi>
                  ) : (
                    <Menu
                      title={m.conversation_branch()}
                      trigger={
                        <Button type="button" variant="link" className="ui-control-sm px-0">
                          {'#' + (path[0]! + 1) + ' → … → #' + (turn + 1)}
                        </Button>
                      }
                      content={<bdi className="text-sm wrap-anywhere">{pathLabel(path)}</bdi>}
                    />
                  )}
                  {answer.reply !== undefined && ' · ' + m.conversation_reply() + ' #' + (answer.reply + 1)}
                </div>
              </header>
              {prompt ? (
                <div className="grid min-w-0 gap-1 border-s-2 ps-3">
                  <p className={help}>
                    #{prompt.turn + 1} · <bdi>{prompt.speaker}</bdi>
                  </p>
                  <p dir="auto" className="max-h-[30dvh] overflow-y-auto whitespace-pre-wrap">
                    {prompt.text}
                  </p>
                  <Evidence turn={prompt} />
                </div>
              ) : (
                <p className={help}>{m.conversation_pair_missing()}</p>
              )}
              <div className="grid min-w-0 gap-1">
                <p className="text-sm font-semibold">
                  #{turn + 1} · <bdi>{answer.speaker}</bdi>
                  {(model || answer.agent) && (
                    <>
                      {' '}
                      · <bdi>{model || m.conversation_model() + ' · ' + m.library_rich_source_unknown()}</bdi>
                    </>
                  )}
                </p>
                {provenance && (
                  <p className={help}>
                    {provenance === 'imported' ? m.conversation_imported() : m.conversation_declared()}
                  </p>
                )}
                <AnswerBody runs={runs[i]!} mark={changes[change]?.[i]?.mark} />
                <Evidence turn={answer} />
              </div>
              {actions(pick, answer)}
            </section>
          );
        })}
      </div>
    </>
  );
}
