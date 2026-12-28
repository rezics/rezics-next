import type { BoardItem, SubjectBoard } from '@rezics/document';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, Download, Shuffle, Undo2, Users } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../authoring-departure';
import { ChallengeComparison, position } from './challenge-comparison';
import {
  begin,
  challengeFile,
  challengeFormat,
  copyNumbers,
  question,
  repeated,
  sharesOccurrence,
  standings,
  type Round,
} from './challenge-model';
import { createBoard } from './layout';
import { destinationName } from './layout-labels';
import { boardNames } from './editor-input';
import { downloadBoardFile } from './model';
import { usePreviews } from './preview-scope';
import { RankCircle } from './rank-circle';
import { SnapshotComparison } from './rank-snapshot';
import { BoardFile, type SnapshotChoice } from './rank-files';
import type { Answer } from './challenge-answer';
import { AnswerChoice, AnswerReview, ApplyOrder } from './rank-answer';
import { answerCopy } from './rank-answer-copy';

type Props = { board: SubjectBoard; prior: Answer | undefined; apply: (answer: SubjectBoard) => void };
type Step = Round & { correction?: boolean };

export function RankChallenge({
  initial,
  prior,
  board,
  apply,
  opener,
  close,
}: Props & { initial: SnapshotChoice | undefined; opener: RefObject<HTMLButtonElement | null>; close: () => void }) {
  const [open, setOpen] = useState(true);
  const t = answerCopy();
  const [history, setHistory] = useState<Step[]>(() => [begin(board, prior?.passed)]);
  const [reasons, setReasons] = useState<ReadonlyMap<string, string>>(() => prior?.reasons ?? new Map());
  const [approved, approve] = useState(() => prior && { board, answer: prior });
  const [view, setView] = useState<'guide' | 'review' | 'file' | 'apply' | 'blank' | 'compare' | 'circle' | 'saved'>(
    initial ? 'saved' : 'review',
  );
  const [circleStarted, startCircle] = useState(false);
  const [blank, setBlank] = useState<SubjectBoard>();
  const [other, setOther] = useState<
    | { source: 'file'; board: SubjectBoard; filename: string; earlier: boolean; answer: Answer | undefined }
    | { source: 'saved'; choice?: SnapshotChoice }
  >(initial ? { source: 'saved', choice: initial } : undefined);
  const round = history.at(-1)!;
  const draft = round.board;
  const mine = useMemo<Answer>(
    () =>
      approved?.board === draft && approved.answer.passed === round.passed
        ? approved.answer
        : {
            passed: round.passed,
            reasons: new Map(),
          },
    [approved, draft, round.passed],
  );
  const changed = draft !== board;
  const details = round.passed.size > 0 || reasons.size > 0;
  const leave = useAuthoringDeparture(
    changed || history.length > 1 || (reasons !== prior?.reasons && (reasons.size > 0 || !!prior?.reasons.size)),
    false,
    'ranking',
    () => setOpen(false),
    undefined,
    undefined,
    {
      title: m.board_preview_discard(),
      unsaved: m.rank_leave(),
      pending: m.thread_authoring_leave_pending(),
      discardAction: m.board_preview_leave(),
    },
  );
  const { item, peer, cells, pool, prefer, place } = question(round);
  const ids = draft.items.flatMap((entry) => (entry.subjectId ? [entry.subjectId] : []));
  const records = usePreviews(ids);
  const copies = useMemo(() => copyNumbers(board), [board]);
  const local = new Set(draft.items);
  function name(entry: BoardItem) {
    const title = records.get(entry.subjectId)?.title;
    const label = [entry.label?.trim(), title !== entry.label?.trim() ? title : '', entry.subjectId]
      .filter(Boolean)
      .join(' · ');
    const copy = local.has(entry) && copies.get(entry.key);
    return copy ? label + ' (' + copy + ')' : label;
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const choice = useRef<HTMLButtonElement>(null);
  const keepFocus = useRef(false);
  useLayoutEffect(() => {
    if (keepFocus.current) {
      keepFocus.current = false;
      return;
    }
    if (view !== 'compare' && view !== 'saved') (view === 'guide' ? choice : heading).current?.focus();
  }, [view, round]);
  function advance(next: Round) {
    setHistory([...history.slice(-50), next]);
    if (!question(next).item) setView('review');
  }
  function undo() {
    const previous = history.slice(0, -1);
    setHistory(previous);
    if (view !== 'compare' && view !== 'saved')
      setView(!round.correction && question(previous.at(-1)!).item ? 'guide' : 'review');
  }
  function correct(next: SubjectBoard) {
    const passed = new Set(
      next.items.filter((entry) => entry.cell === -1 && round.passed.has(entry.key)).map((entry) => entry.key),
    );
    setHistory([...history.slice(-50), { ...begin(next, passed), correction: true }]);
  }
  function toggle(key: string) {
    const passed = new Set(round.passed);
    if (passed.has(key)) passed.delete(key);
    else passed.add(key);
    if (view === 'guide') advance(begin(draft, passed, round.deferred));
    else {
      keepFocus.current = true;
      setHistory([...history.slice(-50), { ...begin(draft, passed), correction: true }]);
    }
  }
  function adopt() {
    leave.release();
    apply(draft);
    setOpen(false);
  }
  function compare(value: SubjectBoard, filename: string, answer: Answer | undefined, earlier = false) {
    setOther({ source: 'file', board: value, filename, answer, earlier });
    setView('compare');
  }
  const creating = view === 'blank';
  const reviewing = view === 'review';
  const current = creating ? blank! : draft;
  const duplicate = repeated(current);
  const placed = draft.items.length - pool.length;
  const titles = {
    guide: peer ? m.rank_find_question() : draft.kind === 'tier' ? m.rank_challenge_tier() : m.rank_challenge_first(),
    review: m.rank_challenge_answer(),
    file: t.review,
    apply: m.rank_use_order(),
    blank: m.rank_challenge_blank(),
    compare: m.board_compare_title(),
    circle: m.rank_circle_action(),
    saved: m.rank_snapshot_action(),
  };
  const remaining = pool.length - round.passed.size;
  const progress = m.rank_challenge_progress({ placed, total: draft.items.length, remaining });
  const option =
    'ui-control min-h-14 h-auto min-w-0 justify-start rounded-xl px-4 py-3 text-start text-base whitespace-normal wrap-anywhere';
  return (
    <ResponsiveDialog
      open={open}
      title={m.rank_challenge_action()}
      description={
        [m.rank_challenge_action(), m.rank_challenge_answer()].includes(board.title.trim())
          ? boardNames()[board.kind]
          : board.title.trim() || boardNames()[board.kind]
      }
      className="sm:max-w-2xl"
      closeLabel={m.post_sections_close()}
      finalFocus={() => opener.current ?? false}
      onOpenChange={(next) => {
        if (!next) leave.requestDiscard(() => setOpen(false));
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
    >
      <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
            {titles[view]}
          </h3>
          {!reviewing ? (
            <Button type="button" variant="outline" className="ui-control-sm" onClick={() => setView('review')}>
              <ArrowLeft aria-hidden />
              {m.rank_challenge_answer()}
            </Button>
          ) : null}
        </div>
        {reviewing || view === 'guide' ? (
          <p role="status" className="font-medium tabular-nums">
            {progress}
            {round.passed.size ? ' · ' + t.passed + ' ' + round.passed.size : null}
          </p>
        ) : null}
        {ids.some(records.error) ? (
          <Button
            type="button"
            variant="outline"
            className="ui-control-sm justify-self-start"
            onClick={() => records.retry()}
          >
            {m.document_image_retry()}
          </Button>
        ) : null}
        {view === 'guide' && item ? (
          <>
            {peer ? (
              <>
                <p className="text-muted-foreground">
                  {m.rank_find_range({ low: round.low + 1, high: round.high + 1 })}
                </p>
                <Button
                  type="button"
                  ref={choice}
                  variant="outline"
                  className={option}
                  onClick={() => advance(prefer(true))}
                >
                  <span className="min-w-0">{name(item)}</span>
                  <span className="ms-auto text-sm text-muted-foreground">{m.board_layout_pool()}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={option}
                  aria-live="polite"
                  onClick={() => advance(prefer(false))}
                >
                  <span className="min-w-0">{name(peer)}</span>
                  <span className="ms-auto text-sm text-muted-foreground">#{cells[0]!.indexOf(peer) + 1}</span>
                </Button>
              </>
            ) : (
              <>
                <p aria-live="polite" className="rounded-xl bg-muted p-4 text-lg font-medium">
                  {name(item)}
                </p>
                <div className="flex flex-wrap gap-2">
                  {cells.map((_, index) => (
                    <Button
                      type="button"
                      key={index}
                      ref={index === 0 ? choice : undefined}
                      className="ui-control h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
                      variant={draft.kind === 'tier' ? 'outline' : 'default'}
                      onClick={() => advance(place(index))}
                    >
                      {draft.kind === 'tier'
                        ? '#' + (index + 1) + ' · ' + destinationName(draft, index)
                        : m.rank_challenge_start()}
                    </Button>
                  ))}
                </div>
              </>
            )}
            <p className="text-muted-foreground">{t.defer}</p>
            <div className="flex flex-wrap justify-between gap-2 border-t pt-3">
              <Button
                type="button"
                className="ui-control"
                variant="ghost"
                disabled={history.length === 1}
                onClick={undo}
              >
                <Undo2 aria-hidden />
                {m.rank_find_undo()}
              </Button>
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                onClick={() => advance(begin(draft, round.passed, new Set(round.deferred).add(item.key)))}
              >
                {m.rank_challenge_skip()}
              </Button>
              <Button type="button" className="ui-control" variant="outline" onClick={() => toggle(item.key)}>
                {t.pass}
              </Button>
            </div>
          </>
        ) : null}
        {view === 'saved' && other?.source === 'saved' ? (
          <SnapshotComparison
            board={draft}
            initial={other.choice}
            name={name}
            correct={correct}
            undo={round.correction && history.length > 1 ? undo : undefined}
          />
        ) : null}
        {view === 'compare' && other?.source === 'file' ? (
          <ChallengeComparison
            board={draft}
            mine={other.earlier ? undefined : mine}
            theirs={other.answer}
            other={other.board}
            earlier={other.earlier}
            filename={other.filename}
            name={name}
            correct={correct}
            undo={round.correction && history.length > 1 ? undo : undefined}
          />
        ) : null}
        {circleStarted ? <RankCircle active={view === 'circle'} board={draft} answer={mine} name={name} /> : null}
        {view === 'file' ? (
          <AnswerReview
            board={draft}
            name={name}
            reasons={reasons}
            passed={round.passed}
            approve={(answer) => approve({ board: draft, answer })}
          />
        ) : null}
        {view === 'apply' ? (
          <ApplyOrder
            adopt={adopt}
            review={!duplicate && (placed || round.passed.size) ? () => setView('file') : undefined}
          />
        ) : null}
        {reviewing || creating ? (
          <>
            {reviewing ? (
              <div className="flex flex-wrap gap-2">
                {remaining > 0 ? (
                  <Button
                    type="button"
                    variant={changed ? 'outline' : 'default'}
                    className="ui-control"
                    onClick={() => {
                      if (!item) setHistory([...history.slice(0, -1), begin(draft, round.passed)]);
                      setView('guide');
                    }}
                  >
                    {m.rank_challenge_guide()}
                  </Button>
                ) : null}
                {history.length > 1 ? (
                  <Button type="button" variant="ghost" className="ui-control" onClick={undo}>
                    <Undo2 aria-hidden />
                    {m.rank_find_undo()}
                  </Button>
                ) : null}
                {changed ? (
                  <Button type="button" className="ui-control" onClick={() => (details ? setView('apply') : adopt())}>
                    {m.rank_use_order()}
                  </Button>
                ) : null}
              </div>
            ) : (
              <>
                <p>{m.rank_challenge_instructions()}</p>
                {board.kind === 'ranking' ? (
                  <Button
                    type="button"
                    variant={current.kind === 'tier' ? 'secondary' : 'outline'}
                    className="ui-control justify-self-start"
                    aria-pressed={current.kind === 'tier'}
                    onClick={() =>
                      setBlank({
                        ...createBoard(current.kind === 'tier' ? 'ranking' : 'tier'),
                        items: current.items,
                        title: current.title,
                      })
                    }
                  >
                    {m.rank_challenge_ties()}
                  </Button>
                ) : null}
              </>
            )}
            <div className="space-y-1 text-muted-foreground">
              {reviewing ? <p>{t.hint}</p> : null}
              {reviewing && changed && !details ? <p>{m.rank_challenge_resume()}</p> : null}
              {reviewing && (placed > 0 || round.passed.size > 0) ? (
                <p className="font-medium text-foreground">{m.rank_challenge_reveal()}</p>
              ) : null}
              {creating ? <p>{m.rank_challenge_fields()}</p> : null}
            </div>
            {current.kind === 'tier' ? (
              <p>{current.rows.map((_, i) => destinationName(current, i)).join(' › ')}</p>
            ) : null}
            <ol
              tabIndex={0}
              aria-label={titles[view]}
              className="max-h-[32dvh] divide-y overflow-auto overscroll-contain border-y focus-visible:ring-2 focus-visible:ring-ring"
            >
              {standings(current).map((entry) => (
                <li key={entry.item.key} className="flex min-h-10 flex-wrap items-center gap-1 px-1 py-1">
                  <span className="min-w-0 flex-1 basis-28 font-medium">
                    <bdi>{name(entry.item)}</bdi>
                    {reviewing ? (
                      <span className="block text-muted-foreground font-normal tabular-nums">
                        {position(current, entry, false, mine)}
                      </span>
                    ) : null}
                    {reviewing &&
                    (other?.source === 'saved' || other?.earlier) &&
                    copies.has(entry.item.key) &&
                    entry.item.note ? (
                      <span className="block text-xs text-muted-foreground">{entry.item.note}</span>
                    ) : null}
                  </span>
                  {reviewing ? (
                    <AnswerChoice
                      entry={entry}
                      label={name(entry.item)}
                      passed={round.passed.has(entry.item.key)}
                      reason={reasons.get(entry.item.key) ?? ''}
                      toggle={() => toggle(entry.item.key)}
                      write={(value) => {
                        const next = new Map(reasons);
                        if (value) next.set(entry.item.key, value);
                        else next.delete(entry.item.key);
                        setReasons(next);
                        approve(undefined);
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ol>
            {duplicate ? <p role="alert">{m.rank_challenge_duplicate()}</p> : null}
            <div className="flex flex-wrap gap-2">
              {creating || placed > 0 || round.passed.size > 0 ? (
                <Button
                  type="button"
                  className="ui-control"
                  variant={creating ? 'default' : 'outline'}
                  disabled={duplicate}
                  onClick={() => (creating ? downloadBoardFile(current, 'challenge') : setView('file'))}
                >
                  <Download aria-hidden />
                  {creating ? m.rank_challenge_download() : t.review}
                </Button>
              ) : null}
              {reviewing ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  onClick={() => {
                    setBlank(challengeFile(draft, true));
                    setView('blank');
                  }}
                >
                  <Shuffle aria-hidden />
                  {m.rank_challenge_blank()}
                </Button>
              ) : null}
            </div>
            {reviewing ? (
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  onClick={() => {
                    setOther({ source: 'saved' });
                    setView('saved');
                  }}
                >
                  {m.rank_snapshot_action()}
                </Button>
                <BoardFile
                  answers
                  label={m.rank_challenge_compare()}
                  onOpen={compare}
                  validate={(value) => (challengeFormat(value) ? undefined : m.rank_challenge_format())}
                />
                <div className="min-w-0">
                  <BoardFile
                    label={m.rank_history_compare()}
                    onOpen={(value, file) => compare(value, file, undefined, true)}
                    validate={(value) => {
                      if (!challengeFormat(value)) return m.rank_challenge_format();
                      return sharesOccurrence(draft, value) ? undefined : m.rank_history_unrelated();
                    }}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  disabled={duplicate}
                  onClick={() => {
                    startCircle(true);
                    setView('circle');
                  }}
                >
                  <Users aria-hidden />
                  {m.rank_circle_action()}
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </ResponsiveDialog>
  );
}
