import { t } from 'elysia';
import type { Static } from 'typebox';

const closed = { additionalProperties: false };
const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const nullableId = t.Union([id, t.Null()]);
const revision = t.Integer({ minimum: 0, maximum: 2147483647 });
const note = t.String({ minLength: 1, maxLength: 1000 });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
export const ReportTriageSchema = t.Object(
  { revision, assigneeId: nullableId, offeredTo: nullableId, urgent: t.Boolean() },
  closed,
);
export type ReportTriage = Static<typeof ReportTriageSchema>;
export const TriageNotesSchema = t.Array(
  t.Object({ revision, actorId: id, writtenAt: t.String({ format: 'date-time' }), text: note }, closed),
  { maxItems: 10 },
);
export type TriageNotes = Static<typeof TriageNotesSchema>;
export const TriageCommandSchema = t.Union([
  t.Object({ revision, action: t.Literal('claim') }, closed),
  t.Object({ revision, action: t.Literal('release') }, closed),
  t.Object({ revision, action: t.Literal('offer'), accountId: id }, closed),
  t.Object({ revision, action: t.Literal('cancel') }, closed),
  t.Object({ revision, action: t.Literal('priority'), urgent: t.Boolean() }, closed),
  t.Object({ revision, action: t.Literal('note'), text: note }, closed),
]);
export type TriageCommand = Static<typeof TriageCommandSchema>;
export const TaskQuerySchema = t.Object(
  {
    limit: t.Optional(t.Numeric({ minimum: 1, maximum: 20, multipleOf: 1 })),
    cursor: t.Optional(cursor),
    reportId: t.Optional(id),
  },
  closed,
);
export const TaskPageSchema = t.Object(
  {
    entries: t.Array(
      t.Object(
        {
          reportId: id,
          targetKind: t.Union([
            t.Literal('realm'),
            t.Literal('thread'),
            t.Literal('post'),
            t.Literal('board'),
            t.Literal('subject'),
            t.Literal('account'),
            t.Literal('manuscript'),
          ]),
          targetId: id,
          placeId: nullableId,
          publicationKind: t.Union([t.Literal('discussion'), t.Literal('review'), t.Null()]),
          pending: t.Boolean(),
          reason: t.String({ maxLength: 32 }),
          createdAt: t.String({ format: 'date-time' }),
          triage: ReportTriageSchema,
        },
        closed,
      ),
      { maxItems: 20 },
    ),
    next: t.Union([cursor, t.Null()]),
  },
  closed,
);
export type TaskPage = Static<typeof TaskPageSchema>;
