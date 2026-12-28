import type { BoardItem, SubjectBoard } from '@rezics/document';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { ArrowLeft, ChevronRight, Undo2 } from 'lucide-react';
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { compareAnswers, relation, type Match, type Standing } from './challenge-model';
import { Movement } from './compare';
import { destinationName } from './layout-labels';
import { groupedItems, placeItems, type Destination } from './layout-model';
import { RankChoices } from './rank-finder';
import type { Answer } from './challenge-answer';
import { answerCopy } from './rank-answer-copy';

export function position(board: SubjectBoard, entry?: Standing, ambiguous = false, answer?: Answer) {
  if (!entry) return ambiguous ? '—' : m.rank_challenge_absent();
  if (entry.level == null && answer && !ambiguous)
    return answer.passed.has(entry.item.key) ? answerCopy().passed : answerCopy().pending;
  if (entry.level == null) return m.board_layout_pool();
  const rank = '#' + (entry.level + 1);
  return board.kind === 'ranking' ? rank : rank + ' · ' + destinationName(board, entry.level);
}

export function AnswerReason({ label, reason }: { label: string; reason: string | undefined }) {
  if (!reason) return null;
  return (
    <p className="py-1">
      <span className="text-muted-foreground">
        <bdi>{label}</bdi> ·{' '}
      </span>
      <bdi>{reason}</bdi>
    </p>
  );
}

const cell = 'px-1.5 py-2 text-start whitespace-normal wrap-anywhere sm:px-3';
const candidate = (row: Match) => (row.yours ?? row.theirs)!.item;
type Props = {
  board: SubjectBoard;
  mine?: Answer | undefined;
  theirs?: Answer | undefined;
  other: SubjectBoard;
  filename: string;
  earlier: boolean;
  saved?: boolean;
  name: (item: BoardItem) => string;
  correct: (next: SubjectBoard) => void;
  undo: (() => void) | undefined;
};

function Correction({
  board,
  name,
  item,
  move,
  cancel,
}: Pick<Props, 'board' | 'name'> & { item: BoardItem; move: (target: Destination) => void; cancel: () => void }) {
  const { cells, pool } = groupedItems(board);
  function local(entry: BoardItem) {
    return (
      <>
        <bdi>{name(entry)}</bdi>
        {entry.note ? <span className="block text-sm text-muted-foreground">{entry.note}</span> : null}
      </>
    );
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{board.kind === 'ranking' ? m.rank_find_action() : m.rank_challenge_tier()}</h4>
        <Button type="button" variant="outline" className="ui-control-sm" onClick={cancel}>
          {m.action_cancel()}
        </Button>
      </div>
      {board.kind === 'ranking' ? (
        <RankChoices
          item={item}
          ranked={cells[0]!}
          pool={pool}
          renderItem={local}
          close={cancel}
          place={(before) => move(before ? { cell: 0, anchor: before.key } : { cell: 0 })}
        />
      ) : (
        <>
          <div className="rounded-xl bg-muted p-3 font-medium">{local(item)}</div>
          <div className="flex flex-wrap gap-2">
            {cells.map((_, index) => (
              <Button
                key={index}
                type="button"
                variant={item.cell === index ? 'secondary' : 'outline'}
                disabled={item.cell === index}
                className="ui-control h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
                onClick={() => move({ cell: index })}
              >
                {'#' + (index + 1) + ' · ' + destinationName(board, index)}
              </Button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function ChallengeComparison({
  board,
  mine,
  other,
  theirs,
  earlier,
  saved,
  filename,
  name,
  correct,
  undo,
}: Props) {
  const { rows, counts, shared, scale } = useMemo(() => compareAnswers(board, other, earlier), [board, other, earlier]);
  const [query, search] = useState('');
  const [scope, filter] = useState('all');
  const [selected, select] = useState<string>();
  const [editing, edit] = useState(false);
  const heading = useRef<HTMLParagraphElement>(null);
  const [previous, setPrevious] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const focused = rows.find((row) => row.yours && row.yours.item.key === selected);
  const entry = focused?.yours?.item;
  const peer = saved ? m.rank_snapshot_saved() : earlier ? m.rank_history_earlier() : m.rank_challenge_friend();
  const needle = query.trim().normalize('NFC').toLowerCase();
  const options = [
    { value: 'all', label: m.rank_history_all(), rows },
    {
      value: 'differences',
      label: m.board_compare_differences(),
      rows: rows.filter((row) => row.disputed || row.movement || row.unplaced || row.missing || row.ambiguous),
    },
    ...(scale ? [{ value: 'moved', label: m.rank_history_moved(), rows: rows.filter((row) => row.movement) }] : []),
    { value: 'disputed', label: m.rank_circle_split(), rows: rows.filter((row) => row.disputed) },
    { value: 'missing', label: m.rank_history_missing(), rows: rows.filter((row) => row.missing) },
    { value: 'pool', label: m.board_layout_pool(), rows: rows.filter((row) => row.unplaced) },
  ];
  const visible = focused
    ? [
        focused,
        ...rows.filter((row) => {
          const result = relation(focused, row);
          return row !== focused && (result === 'split' || result === 'reversed' || result === 'tied');
        }),
      ]
    : options
        .find((option) => option.value === scope)!
        .rows.filter((row) => name(candidate(row)).normalize('NFC').toLowerCase().includes(needle));

  useLayoutEffect(() => {
    if (editing && board.kind === 'ranking') return;
    const target = !selected && trigger.current ? trigger.current : heading.current;
    target?.focus();
    target?.scrollIntoView({ block: target === heading.current ? 'start' : 'nearest' });
  }, [selected, editing, board]);

  function move(target: Destination) {
    correct(placeItems(board, new Set([entry!.key]), target));
    edit(false);
  }

  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p ref={heading} tabIndex={-1} className="scroll-mt-28 outline-none">
          {peer} · <bdi>{filename}</bdi>
        </p>
        {!editing && undo ? (
          <Button type="button" className="ui-control-sm" variant="outline" onClick={undo}>
            <Undo2 aria-hidden />
            {m.rank_find_undo()}
          </Button>
        ) : null}
      </div>
      {editing && entry ? (
        <Correction board={board} item={entry} name={name} move={move} cancel={() => edit(false)} />
      ) : (
        <>
          {entry && focused ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  onClick={() => {
                    setPrevious(entry.key);
                    select(undefined);
                  }}
                >
                  <ArrowLeft aria-hidden />
                  {m.rank_challenge_back()}
                </Button>
                <Button type="button" className="ui-control" onClick={() => edit(true)}>
                  {board.kind === 'ranking' ? m.rank_find_action() : m.rank_challenge_tier()}
                </Button>
                {entry.cell !== -1 ? (
                  <Button type="button" className="ui-control" variant="outline" onClick={() => move({ cell: -1 })}>
                    {m.rank_challenge_skip()}
                  </Button>
                ) : null}
              </div>
              <p role="status" className="font-medium">
                {name(entry)} ·{' '}
                {focused.yours?.level == null || focused.theirs?.level == null || shared < 2
                  ? m.rank_history_unknown()
                  : m.rank_circle_divided({ count: focused.disputed })}
              </p>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <p className="font-semibold">
                  {m.rank_challenge_shared({ count: shared, omitted: rows.length - shared })}
                </p>
                <p>{shared < 2 ? m.rank_challenge_no_pairs() : m.rank_challenge_pairs(counts)}</p>
                <p className="text-muted-foreground">{earlier ? m.rank_history_method() : m.rank_challenge_method()}</p>
              </div>
              <div className="grid min-w-0 grid-cols-2 items-center gap-2 sm:grid-cols-[1fr_14rem]">
                <Input
                  type="search"
                  placeholder={m.board_compare_search()}
                  aria-label={m.board_compare_search()}
                  value={query}
                  onChange={(event) => {
                    setPrevious(undefined);
                    search(event.currentTarget.value);
                  }}
                />
                <ChoiceField
                  wrap
                  aria-label={m.rank_history_filter()}
                  value={scope}
                  onValueChange={(next) => {
                    setPrevious(undefined);
                    filter(next);
                  }}
                  items={options.map(({ value, label, rows }) => ({ value, label: label + ' · ' + rows.length }))}
                />
              </div>
              {previous && !visible.some((row) => row.yours?.item.key === previous) ? (
                <p role="status">{m.rank_history_hidden()}</p>
              ) : null}
            </>
          )}
          <div
            key={selected ?? ''}
            role="region"
            tabIndex={0}
            aria-label={m.board_compare_title()}
            className="max-h-[46dvh] min-w-0 overflow-auto overscroll-contain focus-visible:ring-2 focus-visible:ring-ring [&>[data-slot=table-container]]:overflow-visible"
          >
            <Table className="table-fixed tabular-nums" aria-label={m.board_compare_title()}>
              <TableHeader className="sticky top-0 z-10 bg-popover">
                <TableRow>
                  <TableHead className={cell + ' w-[46%]'}>
                    {m.board_compare_item()} · {visible.length}
                  </TableHead>
                  <TableHead className={cell}>{peer}</TableHead>
                  <TableHead className={cell}>{m.board_rerank_yours()}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((row) => {
                  const item = candidate(row);
                  const result = focused && row !== focused ? relation(focused, row) : undefined;
                  const key = JSON.stringify([row.yours?.item.key, row.theirs?.item.key]);
                  const here = position(board, row.yours, row.ambiguous, mine);
                  const yourReason = !row.ambiguous && row.yours ? mine?.reasons.get(row.yours.item.key) : undefined;
                  const peerReason =
                    !row.ambiguous && row.theirs ? theirs?.reasons.get(row.theirs.item.key) : undefined;
                  const label = (
                    <span className="min-w-0 text-start">
                      <bdi className="block font-medium">{name(item)}</bdi>
                      {earlier && row.yours?.item.note ? (
                        <span className="block text-xs text-muted-foreground">{row.yours.item.note}</span>
                      ) : null}
                      {result ? (
                        <span className="block text-xs text-muted-foreground">
                          {result === 'reversed'
                            ? m.rank_challenge_reverse()
                            : result === 'tied'
                              ? m.rank_history_tied()
                              : m.rank_challenge_one_tie()}
                        </span>
                      ) : row.ambiguous ? (
                        <span className="block text-xs">{m.rank_challenge_ambiguous()}</span>
                      ) : !focused && row.disputed ? (
                        <span className="block text-xs text-muted-foreground">
                          {m.rank_challenge_conflicts({ count: row.disputed })}
                        </span>
                      ) : null}
                    </span>
                  );
                  return (
                    <Fragment key={key}>
                      <TableRow className={focused === row ? 'bg-muted' : undefined}>
                        <TableCell className={cell + ' py-1'}>
                          {!focused && row.yours ? (
                            <Button
                              ref={previous === item.key ? trigger : undefined}
                              type="button"
                              variant="ghost"
                              className="ui-control-sm h-auto min-h-11 w-full scroll-mt-14 justify-between rounded-md px-0 py-1 whitespace-normal wrap-anywhere"
                              onClick={() => select(item.key)}
                            >
                              {label}
                              <span className="sr-only">{here}</span>
                              <ChevronRight aria-hidden />
                            </Button>
                          ) : (
                            label
                          )}
                        </TableCell>
                        <TableCell className={cell}>{position(other, row.theirs, row.ambiguous, theirs)}</TableCell>
                        <TableCell className={cell}>
                          {here}
                          {row.movement ? <Movement delta={row.movement} /> : null}
                        </TableCell>
                      </TableRow>
                      {yourReason || peerReason ? (
                        <TableRow>
                          <TableCell colSpan={3} className={cell}>
                            <AnswerReason label={peer} reason={peerReason} />
                            <AnswerReason label={m.board_rerank_yours()} reason={yourReason} />
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
            {!visible.length ? (
              <p role="status" className="py-3">
                {m.rank_challenge_empty()}
              </p>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}
