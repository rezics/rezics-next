import type { BoardItem, SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { ArrowLeft, ChevronRight, Files } from 'lucide-react';
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { AnswerReason, position } from './challenge-comparison';
import type { Answer } from './challenge-answer';
import { CircleFiles, sourceName } from './rank-circle-files';
import { contribution, pairTotals, summarize, type Contribution } from './rank-circle-model';

type Props = { active: boolean; board: SubjectBoard; answer: Answer; name: (item: BoardItem) => string };
const cell = 'px-1 py-2 text-start whitespace-normal wrap-anywhere sm:px-3';

function place(source: Contribution, key: string) {
  const entry = source.positions.get(key);
  return entry === null ? m.rank_challenge_ambiguous() : position(source.board, entry, false, source.answer);
}

function reason(source: Contribution, key: string) {
  const entry = source.positions.get(key);
  return entry ? source.answer?.reasons.get(entry.item.key) : undefined;
}

function Evidence({
  sources,
  labels,
  first,
  second,
}: {
  sources: Contribution[];
  labels: Map<string, string>;
  first: string;
  second?: string;
}) {
  if (!second) {
    const count = sources.filter(({ positions }) => positions.get(first)?.level != null).length;
    return (
      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-medium">
          {m.rank_circle_placed({ count, total: sources.length })}
        </summary>
        <ul className="divide-y border-y">
          {sources.map((source) => (
            <li key={source.id} className="py-2">
              <div className="flex justify-between gap-3">
                <bdi>{sourceName(source)}</bdi>
                <span className="shrink-0 max-w-[42%] text-end">{place(source, first)}</span>
              </div>
              <AnswerReason label={labels.get(first)!} reason={reason(source, first)} />
            </li>
          ))}
        </ul>
      </details>
    );
  }
  const totals = pairTotals(sources, first, second);
  return (
    <>
      <div className="grid gap-1 rounded-xl bg-muted p-3 tabular-nums" role="status">
        <p className="flex justify-between gap-2">
          <bdi>{labels.get(first)}</bdi>
          <strong>{m.rank_circle_first({ count: totals.higher })}</strong>
        </p>
        <p className="flex justify-between gap-2">
          <bdi>{labels.get(second)}</bdi>
          <strong>{m.rank_circle_first({ count: totals.lower })}</strong>
        </p>
        <p className="text-muted-foreground">{m.rank_circle_ties(totals)}</p>
      </div>
      <Table className="table-fixed tabular-nums" aria-label={m.rank_circle_action()}>
        <TableHeader>
          <TableRow>
            <TableHead className={cell + ' w-[40%]'}>{m.rank_circle_sources()}</TableHead>
            <TableHead className={cell}>{labels.get(first)}</TableHead>
            <TableHead className={cell}>{labels.get(second)}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sources.map((source) => (
            <Fragment key={source.id}>
              <TableRow>
                <TableCell className={cell}>
                  <bdi>{sourceName(source)}</bdi>
                </TableCell>
                <TableCell className={cell}>{place(source, first)}</TableCell>
                <TableCell className={cell}>{place(source, second)}</TableCell>
              </TableRow>
              {reason(source, first) || reason(source, second) ? (
                <TableRow>
                  <TableCell colSpan={3} className={cell}>
                    <AnswerReason label={labels.get(first)!} reason={reason(source, first)} />
                    <AnswerReason label={labels.get(second)!} reason={reason(source, second)} />
                  </TableCell>
                </TableRow>
              ) : null}
            </Fragment>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

export function RankCircle({ active, board, answer, name }: Props) {
  const [files, setFiles] = useState<Contribution[]>([]);
  const [includeOwn, setIncludeOwn] = useState(false);
  const [managing, manage] = useState(true);
  const [withdrawn, setWithdrawn] = useState(new Set<string>());
  const [first, select] = useState<string>();
  const [second, compare] = useState<string>();
  const [query, search] = useState('');
  const [peerQuery, searchPeers] = useState('');
  const [different, filter] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const own = useMemo(() => contribution(board, '', 0, answer), [board, answer]);
  const duplicate = files.find((file) => file.signature === own.signature);
  const sources = useMemo(
    () => [{ ...own, included: includeOwn && !duplicate }, ...files],
    [own, includeOwn, files, duplicate],
  );
  const selected = useMemo(() => sources.filter((row) => row.included), [sources]);
  const summary = useMemo(() => {
    if (!active || managing || first) return;
    const keys = [...own.positions].filter(([key, entry]) => entry && !withdrawn.has(key)).map(([key]) => key);
    return summarize(keys, selected);
  }, [active, managing, first, own, withdrawn, selected]);
  useLayoutEffect(() => {
    if (active) heading.current?.focus();
  }, [active, managing, first, second]);
  if (!active) return null;

  const labels = new Map([...own.positions].map(([key, entry]) => [key, entry ? name(entry.item) : '']));
  const needle = (first ? peerQuery : query).trim().normalize('NFC').toLowerCase();
  const rows = [...labels]
    .filter(
      ([key, label]) =>
        !managing &&
        !second &&
        key !== first &&
        (!first || !withdrawn.has(key)) &&
        label.normalize('NFC').toLowerCase().includes(needle),
    )
    .flatMap(([key, label]) => {
      const row = summary?.get(key);
      const pair = first ? pairTotals(selected, first, key) : undefined;
      if (different && !(pair?.divided || row?.divided)) return [];
      return [{ key, label, row, pair }];
    })
    .sort((a, b) => {
      // The overview counts disputed opponents. A single pair has no such ordering.
      if (different && a.row && b.row && a.row.divided !== b.row.divided) return b.row.divided - a.row.divided;
      return a.label.localeCompare(b.label, getLocale());
    });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 ref={heading} tabIndex={-1} className="font-semibold outline-none" role="status">
          {m.rank_circle_count({ count: selected.length })}
        </h4>
        <Button
          type="button"
          variant={managing && selected.length ? 'default' : 'outline'}
          className="ui-control"
          onClick={() => manage(!managing)}
        >
          {managing ? <ChevronRight aria-hidden /> : <Files aria-hidden />}
          {managing ? m.rank_circle_results() : m.rank_circle_sources()}
        </Button>
      </div>
      {duplicate ? (
        <p role="status">
          {m.rank_challenge_answer()} · {m.rank_circle_duplicate({ source: sourceName(duplicate) })}
        </p>
      ) : null}
      {managing ? (
        <CircleFiles
          sources={sources}
          name={name}
          update={(next) => {
            setIncludeOwn(next[0]!.included);
            setFiles(next.slice(1));
          }}
        />
      ) : (
        <>
          {first ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                className="ui-control-sm"
                variant="outline"
                onClick={() => {
                  if (second) compare(undefined);
                  else select(undefined);
                }}
              >
                <ArrowLeft aria-hidden />
                {second ? m.rank_circle_pairs() : m.rank_challenge_back()}
              </Button>
              {!second ? (
                <>
                  <strong>
                    <bdi>{labels.get(first)}</bdi>
                  </strong>
                  <Button
                    type="button"
                    className="ui-control-sm ms-auto"
                    variant="ghost"
                    onClick={() => {
                      setWithdrawn(new Set(withdrawn).add(first));
                      filter(false);
                      select(undefined);
                    }}
                  >
                    {m.rank_circle_withdraw()}
                    <span className="sr-only">{labels.get(first)}</span>
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
          {!selected.length ? <p role="status">{m.rank_circle_empty()}</p> : null}
          {first ? <Evidence first={first} {...(second && { second })} sources={selected} labels={labels} /> : null}
          {!second ? (
            <>
              <p className="text-muted-foreground">{first ? m.rank_circle_detail() : m.rank_circle_method()}</p>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="search"
                  className="min-w-24 flex-1"
                  aria-label={m.board_compare_search()}
                  placeholder={m.board_compare_search()}
                  value={first ? peerQuery : query}
                  onChange={(event) => (first ? searchPeers : search)(event.currentTarget.value)}
                />
                <Button
                  type="button"
                  className="ui-control-sm"
                  aria-pressed={different}
                  variant={different ? 'secondary' : 'outline'}
                  onClick={() => filter(!different)}
                >
                  {m.board_compare_differences()}
                </Button>
              </div>
              <ul key={first} className="max-h-[44dvh] divide-y overflow-auto overscroll-contain border-y">
                {rows.map(({ key, label, row, pair }) => (
                  <li key={key} className="flex items-center gap-2 py-1">
                    {row || pair ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-h-12 min-w-0 flex-1 justify-between rounded-lg px-2 py-2 text-start whitespace-normal wrap-anywhere"
                        onClick={() => {
                          if (first) compare(key);
                          else {
                            searchPeers('');
                            select(key);
                          }
                        }}
                      >
                        <span className="grid min-w-0 gap-0.5">
                          <span>
                            <bdi className="font-semibold">{label}</bdi>
                            {row ? (
                              <span className="ms-2 text-muted-foreground">
                                {m.rank_circle_placed({ count: row.placed, total: selected.length })}
                              </span>
                            ) : null}
                            {row?.divided || pair?.divided ? (
                              <span className="ms-2">
                                {row ? m.rank_circle_divided({ count: row.divided }) : m.rank_circle_split()}
                              </span>
                            ) : null}
                          </span>
                          <span className="font-normal text-muted-foreground tabular-nums">
                            {row ? m.rank_circle_score(row) : m.rank_circle_pair(pair!)}
                          </span>
                        </span>
                        <ChevronRight aria-hidden />
                      </Button>
                    ) : (
                      <span className="min-w-0 flex-1 px-2 text-muted-foreground">
                        {label} · {m.rank_circle_withdrawn()}
                      </span>
                    )}
                    {!first && !row ? (
                      <Button
                        type="button"
                        className="ui-control-sm"
                        variant="outline"
                        onClick={() => {
                          const next = new Set(withdrawn);
                          next.delete(key);
                          setWithdrawn(next);
                        }}
                      >
                        {m.rank_circle_restore()}
                        <span className="sr-only">{label}</span>
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {!rows.length ? <p role="status">{m.rank_challenge_empty()}</p> : null}
            </>
          ) : null}
        </>
      )}
    </>
  );
}
