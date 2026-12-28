import type { SubjectBoard } from '@rezics/document';
import { identity, standings, type Standing } from './challenge-model';
import type { Answer } from './challenge-answer';

export const circleFileLimit = 16;

export function contribution(board: SubjectBoard, filename: string, id: number, answer?: Answer) {
  const entries = standings(board);
  const positions = new Map<string, Standing | null>();
  for (const entry of entries) {
    const key = identity(entry.item);
    positions.set(key, positions.has(key) ? null : entry);
  }
  // New challenge downloads use fresh occurrence keys. Equal preferences alone
  // cannot tell us whether someone imported the same answer twice.
  const signature = JSON.stringify([board.kind, entries.map(({ item, level }) => [item.key, identity(item), level])]);
  return { board, answer, filename, id, positions, signature, included: id !== 0 };
}

export type Contribution = ReturnType<typeof contribution>;

export function pairTotals(sources: Contribution[], first: string, second: string) {
  let higher = 0;
  let lower = 0;
  let tied = 0;
  let skipped = 0;
  for (const { positions } of sources) {
    const a = positions.get(first)?.level;
    const b = positions.get(second)?.level;
    if (a == null || b == null) skipped++;
    else if (a < b) higher++;
    else if (a > b) lower++;
    else tied++;
  }
  const divided = Number(higher > 0) + Number(lower > 0) + Number(tied > 0) > 1;
  return { higher, lower, tied, skipped, divided };
}

export function summarize(keys: string[], sources: Contribution[]) {
  const rows = keys.map((key) => ({
    key,
    placed: sources.filter(({ positions }) => positions.get(key)?.level != null).length,
    ahead: 0,
    even: 0,
    behind: 0,
    unseen: 0,
    divided: 0,
  }));
  for (const [i, a] of rows.entries()) {
    for (let j = 0; j < i; j++) {
      const b = rows[j]!;
      const pair = pairTotals(sources, a.key, b.key);
      if (pair.divided) {
        a.divided++;
        b.divided++;
      }
      if (!pair.higher && !pair.lower && !pair.tied) {
        a.unseen++;
        b.unseen++;
      } else if (pair.higher === pair.lower) {
        a.even++;
        b.even++;
      } else {
        const [lead, trail] = pair.higher > pair.lower ? [a, b] : [b, a];
        lead.ahead++;
        trail.behind++;
      }
    }
  }
  return new Map(rows.map((row) => [row.key, row]));
}
