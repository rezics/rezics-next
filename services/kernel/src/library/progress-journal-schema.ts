import { t } from 'elysia';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
export const journalRevision = t.Integer({ minimum: 0, maximum: 2_147_483_646 });
const journalDate = t.Object(
  {
    year: t.Integer({ minimum: 1, maximum: 9_999 }),
    month: t.Optional(t.Integer({ minimum: 1, maximum: 12 })),
    day: t.Optional(t.Integer({ minimum: 1, maximum: 31 })),
  },
  closed,
);
export const nullableJournalDate = t.Union([journalDate, t.Null()]);
export const journalWrite = t.Object({ sessionId: id, revision: journalRevision, changed: t.Boolean() }, closed);
