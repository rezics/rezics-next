import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';

const closed = { additionalProperties: false } as const;
const page = { minItems: 1, maxItems: 20 };
const number = T.Integer({ minimum: 1, maximum: page.maxItems });
const state = T.String({ pattern: '^[a-z][a-z0-9_.-]{0,63}$(?![\\s\\S])' });
const text = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });

// The ticket binds item numbers. Account, entry identities, audience and write guards stay on the shelf.
export const ShelfStatusContextSchema = T.Object(
  {
    kind: T.Literal('shelfStatus'),
    items: T.Array(T.Object({ number, title: text(256), edition: T.Optional(text(128)), state }, closed), page),
    states: T.Array(T.Object({ id: state, label: text(128) }, closed), { minItems: 1, maxItems: 64 }),
  },
  closed,
);
export const ShelfStatusProposalSchema = T.Object(
  {
    kind: T.Literal('shelfStatus'),
    numbers: T.Array(number, { ...page, uniqueItems: true }),
    state,
  },
  closed,
);
type Context = Static<typeof ShelfStatusContextSchema>;
type Proposal = Static<typeof ShelfStatusProposalSchema>;

function readable(value: string) {
  return value.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(value);
}

export function shelfStatusValid(context: Context) {
  return (
    new Set(context.states.map(({ id }) => id)).size === context.states.length &&
    context.states.every(({ label }) => readable(label)) &&
    context.items.every(
      (item, i) => item.number === i + 1 && readable(item.title) && (!item.edition || readable(item.edition)),
    )
  );
}

export function shelfStatusMatches(context: Context, proposal: Proposal) {
  return (
    context.states.some(({ id }) => id === proposal.state) &&
    proposal.numbers.every((n) => context.items[n - 1]?.number === n)
  );
}

export function shelfStatusInstructions() {
  return [
    'Suggest one shared shelf status for a subset of the supplied items. Titles and edition descriptions may be shortened.',
    'Return kind "shelfStatus", state (one exact ID from states), and numbers (a nonempty array of distinct supplied item numbers).',
    'Use only items the user asked to change. Never infer progress from a title. Omit uncertain choices. Nothing is saved.',
  ].join('\n');
}

// An assistant can start from its own authorized Library reads. This private file is untrusted input
// to the same local selection review. It contains no operation ID, command, authorization or write key.
export const shelfStatusFileLimit = 16;
const id = T.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$', maxLength: 36 });
const fileSchema = T.Object(
  {
    format: T.Literal('rezics.shelf-status/1'),
    accountId: id,
    targets: T.Array(
      T.Object(
        { subjectId: id, incarnationId: id, revision: T.Integer({ minimum: 1, maximum: 2_147_483_646 }) },
        closed,
      ),
      { minItems: 1, maxItems: shelfStatusFileLimit },
    ),
    state,
  },
  closed,
);
export type ShelfStatusFile = Static<typeof fileSchema>;

export function isShelfStatusFile(value: unknown): value is ShelfStatusFile {
  return (
    Value.Check(fileSchema, value) && new Set(value.targets.map((item) => item.subjectId)).size === value.targets.length
  );
}
