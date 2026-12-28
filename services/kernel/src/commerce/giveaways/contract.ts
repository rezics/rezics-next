import { Type as t, type Static } from 'typebox';
import type { chunkSchema } from '../asset-shop-contract.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ pattern: '^[a-z0-9][a-z0-9._-]{0,63}$' });
const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
const uuid = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const label = t.String({ minLength: 1, maxLength: 144, pattern: '^[^\\x00-\\x1f\\x7f]+$' });
const terms = t.String({ minLength: 1, maxLength: 1024 });
const copies = t.Integer({ minimum: 1, maximum: 100 });
const instant = t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$' });
const file = t.Object(
  {
    name: t.String({ pattern: '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,110}\\.(epub|pdf|txt)$' }),
    size: t.Integer({ minimum: 1, maximum: 32 * 1024 ** 2 }),
    sha256: digest,
  },
  closed,
);
const listing = { id, subjectId: uuid, host: label, edition: label, file };
const allocation = { terms: t.Array(terms, { minItems: 1, maxItems: 4, uniqueItems: true }), limit: copies };
export const inventorySchema = t.Array(t.Object({ ...listing, ...allocation, hostId: uuid }, closed), { maxItems: 32 });
export type Approval = Static<typeof inventorySchema>[number];
const reference = { id, review: digest };
const ticket = t.Union([uuid, t.Null()]);
const moment = t.Union([instant, t.Null()]);
const schedule = { startsAt: instant, endsAt: instant, copies, terms };
export const pageSchema = t.Object(
  {
    items: t.Array(
      t.Object(
        {
          ...listing,
          review: digest,
          title: t.String(),
          own: t.Boolean(),
          allocation: t.Union([t.Object(allocation, closed), t.Null()]),
          publication: t.Union([
            t.Object(
              {
                ...schedule,
                state: t.Union([t.Literal('scheduled'), t.Literal('open'), t.Literal('closed'), t.Literal('drawn')]),
                entries: t.Integer(),
                drawnAt: moment,
                winners: t.Array(uuid, { maxItems: 100 }),
                claimed: t.Integer(),
                ticket,
                claimedAt: moment,
              },
              closed,
            ),
            t.Null(),
          ]),
        },
        closed,
      ),
      { maxItems: 8 },
    ),
    next: t.Union([digest, t.Null()]),
  },
  closed,
);
export const query = t.Object({ after: t.Optional(digest) }, closed);
const decision = { ...reference, confirm: t.Literal(true) };
export const publish = t.Object({ ...decision, ...schedule }, closed);
export const choose = t.Object(decision, closed);
export const ownEntry = t.Object({ ...decision, ticket: uuid }, closed);
export const download = t.Object(
  { ...reference, offset: t.Integer({ minimum: 0, maximum: 32 * 1024 ** 2 - 1 }) },
  closed,
);
export const receipt = t.Object(
  {
    id,
    kind: t.Union([
      t.Literal('publish'),
      t.Literal('draw'),
      t.Literal('enter'),
      t.Literal('withdraw'),
      t.Literal('claim'),
    ]),
  },
  closed,
);
export type GiveawayPage = Static<typeof pageSchema>;
export type GiveawayCommand =
  | ({ kind: 'publish' } & Static<typeof publish>)
  | ({ kind: 'draw' } & Static<typeof choose>)
  | ({ kind: 'enter' } & Static<typeof choose>)
  | ({ kind: 'withdraw' } & Static<typeof ownEntry>)
  | ({ kind: 'claim' } & Static<typeof ownEntry>);
export type GiveawayRequest = {
  accountId: string;
  deadline: number;
  books(ids: string[]): Promise<Map<string, string>>;
};
export interface GiveawayPort {
  page(request: GiveawayRequest, host: boolean, after?: string): Promise<GiveawayPage>;
  commit(request: GiveawayRequest, key: string, command: GiveawayCommand): Promise<Static<typeof receipt>>;
  download(request: GiveawayRequest, input: Static<typeof download>): Promise<Static<typeof chunkSchema>>;
}
