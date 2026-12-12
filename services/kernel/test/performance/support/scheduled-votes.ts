import type { Observation } from './scheduled-journeys.ts';

export type Choice = 'upvote' | 'downvote' | null;

export function scheduledVote(index: number, voters: number): Choice {
  if (!Number.isSafeInteger(voters) || voters < 1) throw new RangeError('A vote lane needs at least one voter');
  return (['upvote', 'downvote', null] as const)[Math.floor(index / voters) % 3]!;
}

/** Voters serialize only their own changes. Keep skipped ordinals in the actor rotation. */
export function expectedChoices(
  rows: readonly Observation[],
  prior: readonly (Choice | undefined)[],
): (Choice | undefined)[] {
  if (!prior.length) throw new RangeError('A vote lane needs at least one voter');
  const result = [...prior];
  let index = 0;
  for (const row of rows) {
    if (row.name !== 'vote') continue;
    // A failed response can follow a durable mutation. A later confirmed choice supersedes it.
    if (row.dispatchedMs !== null)
      result[index % prior.length] =
        row.completedMs !== null && row.error === undefined ? scheduledVote(index, prior.length) : undefined;
    index++;
  }
  return result;
}
