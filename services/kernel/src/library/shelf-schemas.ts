import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { FactSchema } from '../search/http/routes.ts';
import { progressPresentationSchema, SHELF_DIRECTIONS, SHELF_ORDERS } from './contract/index.ts';
import { embedded, subjectFields, viewQuery } from './views.ts';
import { libraryStoredVocabularySchema } from './profile-schemas.ts';

const closed = { additionalProperties: false } as const;
const text = t.String();
const nullable = t.Union([text, t.Null()]);
const revision = t.Integer({ minimum: 1, maximum: 2_147_483_646 });
export function listFacts() {
  return memoizedValue(listFacts, () =>
    t.Optional(t.Record(t.String(), t.Array(FactSchema, { maxItems: 3 }), { maxProperties: 4 })),
  );
}
export const shelfPageQuery = {
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100, default: 20 })),
  cursor: t.Optional(t.String({ maxLength: 4096 })),
};
export function shelfListQuerySchema() {
  return memoizedValue(shelfListQuerySchema, () =>
    t.Object(
      {
        ...viewQuery,
        ...shelfPageQuery,
        page: t.Optional(t.Integer({ minimum: 1, maximum: 2_147_483_647 })),
        state: t.Optional(text),
        titleContains: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
        titlePrefix: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
        orderBy: t.Enum(SHELF_ORDERS),
        direction: t.Optional(t.Enum(SHELF_DIRECTIONS)),
        type: t.Optional(text),
      },
      closed,
    ),
  );
}
export const shelfSummaryQuerySchema = t.Object({ type: t.Optional(text) }, closed);
export const shelfTypesQuerySchema = t.Object(shelfPageQuery, closed);

// Shelf owns its wire schema; progress routes keep their independent schema ownership.
const uuid = t.String({ format: 'uuid' });
export function basicShelfSessionSchema() {
  return memoizedValue(basicShelfSessionSchema, () =>
    t.Object(
      {
        id: uuid,
        subjectId: uuid,
        versionSubjectId: t.Union([uuid, t.Null()]),
        mode: t.Union([t.Literal('scalar_amount'), t.Literal('cursor_position'), t.Literal('completed_units')]),
        unit: libraryStoredVocabularySchema,
        total: nullable,
        amount: nullable,
        locator: nullable,
        position: nullable,
        completedUnitCount: t.Integer({ minimum: 0, maximum: 20_000 }),
        state: t.Union([t.Literal('active'), t.Literal('completed'), t.Literal('abandoned')]),
        revision,
        startedAt: text,
        completedAt: nullable,
      },
      closed,
    ),
  );
}
export function shelfSessionSchema() {
  return memoizedValue(shelfSessionSchema, () =>
    t.Object({ ...basicShelfSessionSchema().properties, presentation: progressPresentationSchema }, closed),
  );
}
export function shelfEntrySchema() {
  return memoizedValue(shelfEntrySchema, () =>
    embedded(
      t.Object(
        {
          subjectId: text,
          incarnationId: t.Optional(t.Union([uuid, t.Null()])),
          state: libraryStoredVocabularySchema,
          audience: t.Union([t.Literal('public'), t.Literal('private')]),
          revision,
          createdAt: text,
          updatedAt: text,
          lastActivityAt: text,
          finishedAt: nullable,
          titleCoverage: t.Optional(t.Union([t.Literal('labelled'), t.Literal('missing')])),
          personalScore: t.Optional(t.Union([t.Integer({ minimum: 0, maximum: 4096 }), t.Null()])),
          priority: t.Optional(t.Union([t.Integer({ minimum: 1, maximum: 100 }), t.Null()])),
          activeProgressSession: t.Union([shelfSessionSchema(), t.Null()]),
        },
        closed,
      ),
      { ...subjectFields(), facts: listFacts() },
    ),
  );
}
const count = t.Integer({ minimum: 0 });
const tab = t.Object({ total: count, shown: count }, closed);
export const shelfSummarySchema = t.Object(
  {
    tabs: t.Object(
      { all: tab, in_progress: tab, planned: tab, completed: tab, paused: tab, dropped: tab, collections: tab },
      closed,
    ),
  },
  closed,
);
export const shelfTypesSchema = t.Object(
  { types: t.Array(t.Object({ type: text, count }, closed)), next: nullable },
  closed,
);

export const shelfScoreQuestionSchema = t.Object(
  {
    id: text,
    meaning: t.Union([text, t.Null()]),
    revision,
    grain: text,
    minimumUnits: t.Integer(),
    maximumUnits: t.Integer(),
    stepUnits: t.Integer(),
    lifecycleState: text,
    lifecycleRevision: revision,
  },
  closed,
);
export const shelfScorePreparationSchema = t.Object(
  {
    installation: t.Union([t.Literal('pending'), t.Literal('installed')]),
    prepared: t.Integer({ minimum: 0, maximum: 100 }),
  },
  closed,
);

export const shelfTitlePreparationSchema = shelfScorePreparationSchema;
