import type { ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { passageId, type StudyCard } from './study-deck';

export type Practice = {
  resumed?: boolean;
  remaining: string[];
  revisit: string[];
  total: number;
  selection?: { kind: 'due' | 'all' | 'missed'; keys: string[]; setName?: string } | undefined;
};
export type PracticeReturn = { round: Practice | undefined; held: ReadonlySet<string>; version: string | null };

export function round(remaining: string[], selection?: Practice['selection']): Practice {
  return { remaining, total: remaining.length, revisit: [], selection };
}

type Controls = { busy: boolean; move: (next?: Practice) => void };

export function PracticeStart({
  cards,
  busy,
  move,
  logMatches,
}: {
  cards: StudyCard[];
  busy: boolean;
  move: (next: Practice) => void;
  logMatches?: number;
}) {
  const missed = cards.filter((card) => card.misses > 0);
  // The log already offers practice for its matches. Only add a choice if totals reach other cards.
  if (logMatches !== undefined && missed.length <= logMatches) return null;
  if (!missed.length) return <p className="text-muted-foreground">{m.study_practice_empty()}</p>;
  return (
    <Button
      variant="outline"
      className="h-auto min-h-9 max-w-full py-1 whitespace-normal"
      disabled={busy}
      onClick={() => {
        // Stable sort keeps the scheduled order within a tie.
        missed.sort((a, b) => b.misses - a.misses);
        move(round(missed.map((card) => passageId(card.target))));
      }}
    >
      {logMatches === undefined
        ? m.study_practice_start({ count: missed.length })
        : m.study_log_totals({ count: missed.length })}
    </Button>
  );
}

export function selectionProgress(practice: Practice) {
  const values = { left: practice.remaining.length, total: practice.total, later: practice.revisit.length };
  if (practice.selection?.kind === 'due') return m.study_set_reviewing(values);
  if (practice.selection?.kind === 'missed') return m.study_set_missed(values);
  return m.study_set_practicing(values);
}

export function PracticeHeading({
  practice,
  busy,
  move,
  choose,
  pause,
}: Controls & { pause: ReactNode; practice: Practice; choose: () => void }) {
  const { total, remaining, revisit } = practice;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span role="status" className="font-semibold tabular-nums">
          {practice.selection || practice.resumed
            ? selectionProgress(practice)
            : remaining.length
              ? m.study_practice_position({ index: total - remaining.length + 1, total })
              : m.study_practice_end()}
        </span>
        {!pause && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => move()}>
            {m.study_practice_exit()}
          </Button>
        )}
      </div>
      {pause}
      {(practice.selection || practice.resumed) && !remaining.length && !revisit.length ? (
        <p className="font-medium">{m.study_practice_end()}</p>
      ) : (
        <p className="text-muted-foreground">
          {practice.selection?.kind === 'due'
            ? m.study_set_graded()
            : practice.selection || practice.resumed
              ? m.study_set_ungraded()
              : m.study_practice_scope()}
        </p>
      )}
      {practice.selection && (
        <Button size="sm" className="me-2" variant="outline" disabled={busy} onClick={choose}>
          {m.study_set_choose()} · {practice.selection.keys.length}
        </Button>
      )}
      {!remaining.length && !!revisit.length && (
        <Button
          className="mt-2 h-auto min-h-9 max-w-full py-1 whitespace-normal"
          disabled={busy}
          onClick={() => move({ ...round(revisit, practice.selection), ...(practice.resumed && { resumed: true }) })}
        >
          {m.study_practice_repeat({ count: revisit.length })}
        </Button>
      )}
    </div>
  );
}

export function PracticeChoices({
  practice,
  revealed,
  busy,
  move,
}: Controls & { practice: Practice; revealed: boolean }) {
  const { remaining, revisit } = practice;
  const next = { ...practice, remaining: remaining.slice(1) };
  return (
    <>
      {revealed && practice.selection?.kind !== 'due' && (
        <Button disabled={busy} onClick={() => move(next)}>
          {m.study_practice_done()}
        </Button>
      )}
      <Button disabled={busy} variant="outline" onClick={() => move({ ...next, revisit: [...revisit, remaining[0]!] })}>
        {m.study_practice_later()}
      </Button>
    </>
  );
}
