import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const kind = T.Literal('list');
const number = T.Integer({ minimum: 1, maximum: 100 });
const line = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });
const selection = { minItems: 2, maxItems: 20 };

// A number names one position in this editor snapshot. Repeated titles have independent positions.
// Keep native occurrence IDs, the filter, notes and the rest of the list in the originating visit.
export const ListContextSchema = T.Object(
  {
    kind,
    revision: T.Integer({ minimum: 1, maximum: 2_147_483_647 }),
    items: T.Array(T.Object({ number, title: line(180) }, closed), selection),
  },
  closed,
);
export const ListProposalSchema = T.Object(
  {
    kind,
    order: T.Array(T.Object({ number, reason: line(240), uncertain: T.Boolean() }, closed), selection),
  },
  closed,
);

type Context = Static<typeof ListContextSchema>;
type Proposal = Static<typeof ListProposalSchema>;

function plain(value: string) {
  return value.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(value);
}

export function listValid({ items }: Pick<Context, 'items'>) {
  return items.every(({ number, title }, index) => number > (items[index - 1]?.number ?? 0) && plain(title));
}

export function listMatches({ items }: Context, { order }: Proposal) {
  const remaining = new Set(items.map(({ number }) => number));
  return (
    order.length === items.length && order.every(({ number, reason }) => remaining.delete(number) && plain(reason))
  );
}

export function listInstructions({ items }: Pick<Context, 'items'>) {
  return [
    'Suggest an order for just these selected entries. Their numbers are current draft positions on one page and can have gaps. Equal titles are separate entries. Titles may be shortened.',
    'Add "order" as an array of {"number":1,"reason":"short explanation","uncertain":true} objects in proposed order. Use each number in [' +
      items.map(({ number }) => number).join(', ') +
      '] exactly once.',
    'Give each entry a nonblank, single-line reason up to 240 characters. Mark uncertain true where the supplied facts do not establish the order. Do not infer missing details or invent differences between repeats.',
  ].join('\n');
}
