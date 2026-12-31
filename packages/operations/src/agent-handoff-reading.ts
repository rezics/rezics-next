import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { previewFactsSchema } from './inference.ts';
import { ReadingPlanSchema, readingPlanInstructions, type ReadingPlan } from './reading-choice.ts';

const closed = { additionalProperties: false } as const;
const kind = T.Literal('reading');
const count = T.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const choice = T.Object(
  {
    type: T.Enum(['schema:Book', 'bf:Instance'] as const),
    status: T.Enum(['match', 'uncertain'] as const),
    facts: previewFactsSchema,
  },
  closed,
);

// Keep the exact live source, search text, identities, queue and private evidence in the reading visit.
export const ReadingContextSchema = T.Object(
  {
    kind,
    source: T.Enum([
      'catalogue',
      'collection',
      'stalled',
      'continuations',
      'series',
      'editions',
      'shelf',
      'planned',
      'owned',
      'next',
    ] as const),
    plan: ReadingPlanSchema,
    examined: count,
    ended: T.Boolean(),
    unavailable: count,
    selected: T.Array(choice, { maxItems: 10 }),
  },
  closed,
);
export const ReadingProposalSchema = T.Object({ kind, plan: ReadingPlanSchema }, closed);
const clean = (text: string) => text.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(text);

export function readingValid({ plan, selected, examined }: Static<typeof ReadingContextSchema>) {
  return (
    selected.length <= examined &&
    selected.every(({ facts }) => !!facts.title.trim() && clean(facts.title)) &&
    plan.unresolved.every(clean)
  );
}

export function readingChanges(before: ReadingPlan, after: ReadingPlan) {
  return (Object.keys(ReadingPlanSchema.properties) as (keyof ReadingPlan)[]).filter((key) => {
    const previous = before[key];
    const next = after[key];
    // Each filter list is a set. Reordering it does not change a search.
    if (Array.isArray(previous) && Array.isArray(next)) {
      const values = new Set<string>(previous);
      return previous.length !== next.length || next.some((value) => !values.has(value));
    }
    return previous !== next;
  });
}

export function readingMatches(
  { plan }: Static<typeof ReadingContextSchema>,
  proposed: Static<typeof ReadingProposalSchema>,
) {
  return proposed.plan.unresolved.every(clean) && readingChanges(plan, proposed.plan).length > 0;
}

export function readingInstructions() {
  return [
    'Add "plan" containing a complete new filter plan. Start with the current plan and change only the requested fields. Preserve all other values.',
    'The selected books are examples only, even at the end of a scan. Unknown facts and uncertain matches are not evidence that a book meets a requirement.',
    ...readingPlanInstructions().slice(1),
  ].join('\n');
}
