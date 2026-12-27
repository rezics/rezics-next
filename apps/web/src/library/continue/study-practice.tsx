import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { passageId, type StudyCard } from './study-deck';

export type Practice = {
  remaining: string[];
  revisit: string[];
  total: number;
};
export type PracticeReturn = { round: Practice; version: string | null };

function round(remaining: string[]): Practice {
  return { remaining, total: remaining.length, revisit: [] };
}

type Controls = { busy: boolean; move: (next?: Practice) => void };

export function PracticeStart({ cards, busy, move }: Controls & { cards: StudyCard[] }) {
  const missed = cards.filter((card) => card.misses > 0);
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
      {m.study_practice_start({ count: missed.length })}
    </Button>
  );
}

export function PracticeHeading({ practice, busy, move }: Controls & { practice: Practice }) {
  const { total, remaining, revisit } = practice;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <span role="status" className="font-semibold tabular-nums">
          {remaining.length
            ? m.study_practice_position({ index: total - remaining.length + 1, total })
            : m.study_practice_end()}
        </span>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => move()}>
          {m.study_practice_exit()}
        </Button>
      </div>
      <p className="text-muted-foreground">{m.study_practice_scope()}</p>
      {!remaining.length && !!revisit.length && (
        <Button
          className="mt-2 h-auto min-h-9 max-w-full py-1 whitespace-normal"
          disabled={busy}
          onClick={() => move(round(revisit))}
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
      {revealed && (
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
