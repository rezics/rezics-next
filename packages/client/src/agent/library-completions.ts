import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { invalidPage, pageLimit } from './changes-checkpoint.ts';
import { AgentError, closed, id, result } from './runtime.ts';

export const completionCheckpoint = t.String({ pattern: '^[A-Za-z0-9_-]+$', maxLength: 1024 });
export const completionKey = t.Object(
  {
    kind: t.Enum(['entry', 'session'] as const),
    position: t.String({ pattern: '^[1-9][0-9]{0,18}$' }),
  },
  closed,
);
const completion = t.Object(
  { ...completionKey.properties, subjectId: id, subjectType: t.String({ minLength: 1 }) },
  closed,
);
const window = t.Object(
  {
    completions: t.Array(completion, { maxItems: pageLimit }),
    unavailable: t.Integer({ minimum: 0, maximum: pageLimit }),
    checkpoint: completionCheckpoint,
    replay: completionCheckpoint,
    end: t.Boolean(),
  },
  closed,
);

type Position = { arrivals: string; pending: boolean } | { replay: string };

export function lostCompletionVisit(): never {
  throw new AgentError(
    'The completion page or its supporting evidence changed. Restart from the last completed checkpoint.',
    { code: 'completion_visit_lost', next: 'restart_selection' },
  );
}

// Losing an in-progress page does not justify discarding the last completed position.
function recover(error: unknown, position?: Position): never {
  if (!(error instanceof AgentError) || !position) throw error;
  const { code } = error.toJSON();
  if (code === 'conflict' && !('replay' in position))
    throw new AgentError('The completion evidence changed. Retry from the same checkpoint.', {
      code: 'completion_changed',
      next: 'retry_same_request',
    });
  if (code === 'invalid_cursor' || code === 'stale_cursor' || code === 'conflict') {
    if ('replay' in position || position.pending) lostCompletionVisit();
    throw new AgentError('Check the missing interval before approving a fresh completion baseline.', {
      code: 'completion_baseline_lost',
      next: 'rebaseline',
    });
  }
  throw error;
}

/** An omitted position only establishes a baseline. Replays keep the same page and visit ceiling. */
export async function readLibraryCompletions(
  client: KernelClient,
  position: Position | undefined,
  limit = pageLimit,
): Promise<Static<typeof window>> {
  const checkpoint = position && ('replay' in position ? position.replay : position.arrivals);
  let page: unknown;
  try {
    page = result(
      await client.libraryCompletions.get({ query: { limit, ...(checkpoint !== undefined && { checkpoint }) } }),
    );
  } catch (error) {
    recover(error, position);
  }
  if (!Value.Check(window, page)) invalidPage();
  const count = page.completions.length + page.unavailable;
  if (
    page.replay === page.checkpoint ||
    count > limit ||
    (!page.end && count !== limit) ||
    (checkpoint === undefined && (!page.end || count)) ||
    (page.checkpoint === checkpoint && (count || (position && 'arrivals' in position && position.pending)))
  )
    invalidPage();
  let previous = 0n;
  for (const row of page.completions) {
    const current = BigInt(row.position);
    if (current <= previous || current > 9_223_372_036_854_775_807n) invalidPage();
    previous = current;
  }
  // Key rotation can reissue a valid range. Prior decisions still belong to the original replay.
  if (position && 'replay' in position && position.replay !== page.replay) lostCompletionVisit();
  return page;
}
