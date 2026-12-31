import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { invalidPage, pageLimit } from './changes-checkpoint.ts';
import { closed, id, result } from './runtime.ts';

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

/** An omitted position only establishes a baseline. Replays keep the same page and visit ceiling. */
export async function readLibraryCompletions(
  client: KernelClient,
  checkpoint?: string,
  limit = pageLimit,
): Promise<Static<typeof window>> {
  const page: unknown = result(
    await client.libraryCompletions.get({ query: { limit, ...(checkpoint !== undefined && { checkpoint }) } }),
  );
  if (!Value.Check(window, page)) invalidPage();
  const count = page.completions.length + page.unavailable;
  if (
    page.replay === page.checkpoint ||
    count > limit ||
    (!page.end && count !== limit) ||
    (checkpoint === undefined && (!page.end || count)) ||
    (count && page.checkpoint === checkpoint)
  )
    invalidPage();
  let previous = 0n;
  for (const { position } of page.completions) {
    const current = BigInt(position);
    if (current <= previous || current > 9_223_372_036_854_775_807n) invalidPage();
    previous = current;
  }
  return page;
}
