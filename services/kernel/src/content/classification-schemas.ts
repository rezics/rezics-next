import { memoizedValue } from '../memoized.ts';
import { DiscussionActivitySchema, ReplyStatus } from './discussion-activity-schema.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import {
  ClassificationFields,
  ClassificationRevision,
  DiscussionChoices,
  OptionDescription,
} from './discussion-classification.ts';

export function classificationSchemas() {
  return memoizedValue(classificationSchemas, buildClassificationSchemas);
}

function buildClassificationSchemas() {
  const closed = { additionalProperties: false } as const;
  const id = t.String({ format: 'uuid' });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const yes = t.Optional(t.Literal('yes'));
  const PublicDiscussionClassificationsQuery = t.Object(
    {
      fieldsOnly: yes,
      filters: t.Optional(t.String({ minLength: 36, maxLength: 1183 })),
      query: t.Optional(t.String({ minLength: 1, maxLength: 256 })),
      questionsOnly: yes,
      replyStatus: t.Optional(ReplyStatus),
      answerStatus: t.Optional(t.Union([t.Literal('accepted'), t.Literal('no-accepted-answer')])),
      descendants: yes,
      match: t.Optional(t.Literal('any')),
      emptyFieldId: t.Optional(id),
      subjectId: t.Optional(id),
      sort: t.Optional(t.Union([t.Literal('newest'), t.Literal('oldest'), t.Literal('active')])),
      cursor: t.Optional(cursor),
    },
    closed,
  );
  const DiscussionClassificationsQuery = t.Object(
    { threadId: t.Optional(id), ...PublicDiscussionClassificationsQuery.properties },
    closed,
  );
  const entry = {
    id,
    title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
    choices: DiscussionChoices,
  };
  const listing = {
    ...entry,
    authorId: id,
    publishedByDelegate: t.Optional(t.Literal(true)),
    publishedAt: t.String({ format: 'date-time' }),
    question: t.Boolean(),
    activity: DiscussionActivitySchema,
    acceptedAnswer: t.Optional(t.Object({ postId: id, revisionId: id }, closed)),
    hasAcceptedAnswer: t.Optional(t.Literal(true)),
  };
  const coverage = t.Union([t.Literal('current'), t.Literal('incomplete')]);
  const name = t.String({ minLength: 1, maxLength: 512 });
  const fieldName = t.String({ minLength: 1, maxLength: 80 });
  const fieldSource = t.Union([t.Literal('assignment'), t.Literal('approval')]);
  const subjects = t.Array(t.Object({ id, type: t.String({ minLength: 1, maxLength: 256 }), name }, closed), {
    maxItems: 65,
  });
  const directoryOption = t.Object(
    {
      id,
      parentId: t.Optional(id),
      label: t.Optional(fieldName),
      description: t.Optional(OptionDescription),
      subjectId: t.Optional(id),
    },
    closed,
  );
  const directoryField = t.Object(
    {
      id,
      name: fieldName,
      source: fieldSource,
      canFilterEmpty: t.Boolean(),
      options: t.Array(directoryOption, { minItems: 1, maxItems: 64 }),
    },
    closed,
  );
  const PublicDiscussionClassificationsResponse = t.Object(
    {
      realmId: id,
      coverage,
      supportsAnswerStatus: t.Boolean(),
      fields: t.Array(directoryField, { maxItems: 8 }),
      subjects,
      discussions: t.Array(t.Object(listing, closed), { maxItems: 12 }),
      nextCursor: t.Union([cursor, t.Null()]),
    },
    closed,
  );
  const PublicDiscussionLabelsQuery = t.Object({ openingRevisionId: id }, closed);
  const PublicDiscussionLabelsResponse = t.Object(
    {
      realmId: id,
      threadId: id,
      openingRevisionId: id,
      labels: t.Array(t.Object({ choiceId: id, fieldName, source: fieldSource, name }, closed), { maxItems: 32 }),
    },
    closed,
  );
  const filingCapacity = t.Union([t.Literal('author'), t.Literal('delegate'), t.Literal('manager')]);
  const DiscussionClassificationsResponse = t.Object(
    {
      realmId: id,
      canManage: t.Boolean(),
      supportsAnswerStatus: t.Boolean(),
      coverage,
      policyRevision: ClassificationRevision,
      fields: ClassificationFields,
      subjects,
      thread: t.Union([
        t.Null(),
        t.Object(
          {
            ...entry,
            boardId: id,
            revision: ClassificationRevision,
            openingRevisionId: id,
            filingAs: t.Union([filingCapacity, t.Null()]),
            approvable: t.Array(id, { maxItems: 64 }),
          },
          closed,
        ),
      ]),
      discussions: t.Array(t.Object({ ...listing, boardId: id }, closed), { maxItems: 12 }),
      nextCursor: t.Union([cursor, t.Null()]),
    },
    closed,
  );
  const DiscussionFieldsInput = t.Object(
    {
      policyRevision: ClassificationRevision,
      fields: ClassificationFields,
    },
    closed,
  );
  const DiscussionAssignmentInput = t.Object(
    {
      policyRevision: ClassificationRevision,
      revision: ClassificationRevision,
      openingRevisionId: id,
      filingAs: filingCapacity,
      choices: DiscussionChoices,
    },
    closed,
  );
  const ClassificationChanged = t.Object({ revision: ClassificationRevision }, closed);
  return {
    PublicDiscussionClassificationsQuery,
    DiscussionClassificationsQuery,
    PublicDiscussionClassificationsResponse,
    PublicDiscussionLabelsQuery,
    PublicDiscussionLabelsResponse,
    DiscussionClassificationsResponse,
    DiscussionFieldsInput,
    DiscussionAssignmentInput,
    ClassificationChanged,
  };
}

type ClassificationSchemas = ReturnType<typeof classificationSchemas>;
export type PublicDiscussionQuery = Static<ClassificationSchemas['PublicDiscussionClassificationsQuery']>;
export type PublicDiscussionResponse = Static<ClassificationSchemas['PublicDiscussionClassificationsResponse']>;
export type PublicDiscussionLabels = Static<ClassificationSchemas['PublicDiscussionLabelsResponse']>;
export type DiscussionQuery = Static<ClassificationSchemas['DiscussionClassificationsQuery']>;
export type DiscussionResponse = Static<ClassificationSchemas['DiscussionClassificationsResponse']>;
export type FieldsInput = Static<ClassificationSchemas['DiscussionFieldsInput']>;
export type AssignmentInput = Static<ClassificationSchemas['DiscussionAssignmentInput']>;
