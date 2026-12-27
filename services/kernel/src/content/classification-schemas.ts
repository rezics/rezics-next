import { t } from 'elysia';
import type { Static } from 'typebox';
import { ClassificationFields, ClassificationRevision, DiscussionChoices } from './discussion-classification.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const yes = t.Optional(t.Literal('yes'));
export const DiscussionClassificationsQuery = t.Object(
  {
    fieldsOnly: yes,
    threadId: t.Optional(id),
    filters: t.Optional(t.String({ minLength: 36, maxLength: 1183 })),
    descendants: yes,
    match: t.Optional(t.Literal('any')),
    emptyFieldId: t.Optional(id),
    subjectId: t.Optional(id),
    questionsOnly: yes,
    answerStatus: t.Optional(t.Union([t.Literal('accepted'), t.Literal('no-accepted-answer')])),
    sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest')])),
    cursor: t.Optional(cursor),
  },
  closed,
);
const entry = {
  id,
  boardId: id,
  title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
  choices: DiscussionChoices,
};
export const DiscussionClassificationsResponse = t.Object(
  {
    realmId: id,
    canManage: t.Boolean(),
    supportsAnswerStatus: t.Boolean(),
    coverage: t.Union([t.Literal('current'), t.Literal('incomplete')]),
    policyRevision: ClassificationRevision,
    fields: ClassificationFields,
    subjects: t.Array(
      t.Object(
        {
          id,
          type: t.String({ minLength: 1, maxLength: 256 }),
          name: t.String({ minLength: 1, maxLength: 512 }),
        },
        closed,
      ),
      { maxItems: 65 },
    ),
    thread: t.Union([
      t.Null(),
      t.Object(
        {
          ...entry,
          revision: ClassificationRevision,
          openingRevisionId: id,
          canClassify: t.Boolean(),
          approvable: t.Array(id, { maxItems: 64 }),
        },
        closed,
      ),
    ]),
    discussions: t.Array(t.Object(entry, closed), { maxItems: 12 }),
    nextCursor: t.Union([cursor, t.Null()]),
  },
  closed,
);
export const DiscussionFieldsInput = t.Object(
  {
    policyRevision: ClassificationRevision,
    fields: ClassificationFields,
  },
  closed,
);
export const DiscussionAssignmentInput = t.Object(
  {
    policyRevision: ClassificationRevision,
    revision: ClassificationRevision,
    openingRevisionId: id,
    asManager: t.Boolean(),
    choices: DiscussionChoices,
  },
  closed,
);
export const ClassificationChanged = t.Object({ revision: ClassificationRevision }, closed);

export type DiscussionQuery = Static<typeof DiscussionClassificationsQuery>;
export type DiscussionResponse = Static<typeof DiscussionClassificationsResponse>;
export type FieldsInput = Static<typeof DiscussionFieldsInput>;
export type AssignmentInput = Static<typeof DiscussionAssignmentInput>;
