import type { BoardItem, SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { compareAnswers, relation, type Match, type Standing } from './challenge-model';
import { destinationName } from './layout-labels';

export function position(board: SubjectBoard, entry?: Standing, ambiguous = false) {
  if (!entry) return ambiguous ? '—' : m.rank_challenge_absent();
  if (entry.level == null) return m.board_layout_pool();
  const rank = '#' + (entry.level + 1);
  return board.kind === 'ranking' ? rank : rank + ' · ' + destinationName(board, entry.level);
}

const cell = 'px-1.5 py-2 text-start whitespace-normal wrap-anywhere sm:px-3';
const candidate = (row: Match) => (row.yours ?? row.theirs)!.item;

export function ChallengeComparison({
  board,
  other,
  name,
}: {
  board: SubjectBoard;
  other: SubjectBoard;
  name: (item: BoardItem) => string;
}) {
  const { rows, counts, shared } = useMemo(() => compareAnswers(board, other), [board, other]);
  const [query, search] = useState('');
  const [different, filter] = useState(false);
  const [expanded, expand] = useState<Match>();
  const needle = query.trim().normalize('NFC').toLowerCase();
  const matching = rows.filter(
    (row) =>
      (!different || row.split || row.reversed || row.yours?.level == null || row.theirs?.level == null) &&
      name(candidate(row)).normalize('NFC').toLowerCase().includes(needle),
  );
  const visible = expanded
    ? [
        expanded,
        ...rows.filter((row) => {
          const result = relation(expanded, row);
          return result === 'split' || result === 'reversed';
        }),
      ]
    : matching;
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="space-y-1">
        <p className="font-semibold">{m.rank_challenge_shared({ count: shared, omitted: rows.length - shared })}</p>
        <p>{shared < 2 ? m.rank_challenge_no_pairs() : m.rank_challenge_pairs(counts)}</p>
        <p className="text-muted-foreground">{m.rank_challenge_method()}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          className="min-w-24 flex-1"
          placeholder={m.board_compare_search()}
          aria-label={m.board_compare_search()}
          value={query}
          onChange={(e) => {
            expand(undefined);
            search(e.currentTarget.value);
          }}
        />
        <Button
          type="button"
          className="ui-control-sm"
          variant={different ? 'secondary' : 'outline'}
          aria-pressed={different}
          onClick={() => {
            expand(undefined);
            filter(!different);
          }}
        >
          {m.board_compare_differences()}
        </Button>
      </div>
      <div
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
              <TableHead className={cell}>{m.board_rerank_yours()}</TableHead>
              <TableHead className={cell}>{m.rank_challenge_friend()}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => {
              const selected = expanded === row;
              const result = expanded && !selected ? relation(expanded, row) : undefined;
              const Icon = selected ? ChevronUp : ChevronDown;
              const key = JSON.stringify([row.yours?.item.key, row.theirs?.item.key]);
              return (
                <TableRow key={key} className={selected ? 'bg-muted' : undefined}>
                  <TableCell className={cell}>
                    <span className="block font-medium">{name(candidate(row))}</span>
                    {result ? (
                      <span className="text-xs text-muted-foreground">
                        {result === 'reversed' ? m.rank_challenge_reverse() : m.rank_challenge_one_tie()}
                      </span>
                    ) : row.ambiguous ? (
                      <span className="text-xs">{m.rank_challenge_ambiguous()}</span>
                    ) : row.reversed || row.split ? (
                      <Button
                        type="button"
                        variant="outline"
                        className="ui-control-sm mt-1 h-auto max-w-full scroll-mt-12 px-2 py-1 text-xs whitespace-normal"
                        aria-expanded={selected}
                        onClick={(event) => {
                          const button = event.currentTarget;
                          expand(selected ? undefined : row);
                          requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
                        }}
                      >
                        {selected
                          ? m.rank_challenge_back()
                          : m.rank_challenge_conflicts({ count: row.reversed + row.split })}
                        <Icon aria-hidden />
                        <span className="sr-only">{name(candidate(row))}</span>
                      </Button>
                    ) : null}
                  </TableCell>
                  <TableCell className={cell}>{position(board, row.yours, row.ambiguous)}</TableCell>
                  <TableCell className={cell}>{position(other, row.theirs, row.ambiguous)}</TableCell>
                </TableRow>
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
    </div>
  );
}
