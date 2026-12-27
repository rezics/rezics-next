import type {
  PublicDiscussionClassificationsPage,
  PublicDiscussionClassificationsQuery,
  PublicDiscussionSubjectsPage,
  PublicDiscussionSubjectsQuery,
  PublicDiscussionLabelsPage,
} from '@rezics/client';
import * as v from 'valibot';
import { discussionOpening, id, subjects } from './discussion-policy-schema';
import { directoryPosition, isSubjectType, matchesSubjectSelection } from './linked-subject-address';
import { validChoiceIds, validManagedQuery } from './managed-address';

const visit = {
  realmId: id,
  subject: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(256))),
  locale: v.pipe(v.string(), v.minLength(2), v.maxLength(64)),
};
const subjectType = v.pipe(v.string(), v.check(isSubjectType));
const cursor = v.pipe(v.string(), v.regex(directoryPosition));
const next = v.nullable(cursor);
const yes = v.exactOptional(v.literal('yes'));
const coverage = v.picklist(['current', 'incomplete']);
const source = v.picklist(['assignment', 'approval']);
const shortName = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(80),
  v.check((value) => !!value.trim()),
);
const name = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(512),
  v.check((value) => !!value.trim()),
);

export const directoryRequest = v.strictObject({
  ...visit,
  query: v.exactOptional(v.pipe(v.string(), v.check(validManagedQuery))),
  filters: v.exactOptional(v.pipe(v.string(), v.maxLength(1183), v.check(validChoiceIds))),
  descendants: yes,
  match: v.exactOptional(v.literal('any')),
  questionsOnly: yes,
  answerStatus: v.exactOptional(v.picklist(['accepted', 'no-accepted-answer'])),
  sort: v.exactOptional(v.picklist(['newest', 'oldest'])),
  emptyFieldId: v.exactOptional(id),
  subjectId: v.exactOptional(id),
  cursor: v.exactOptional(cursor),
});
export const linkedRequest = v.pipe(
  v.strictObject({
    ...visit,
    subjectType: v.exactOptional(subjectType),
    subjectId: v.exactOptional(id),
    directoryCursor: v.exactOptional(cursor),
    threadCursor: v.exactOptional(cursor),
  }),
  v.check((value) => (!value.subjectId || !!value.subjectType) && (!value.threadCursor || !!value.subjectId)),
);
export const labelsRequest = v.strictObject({ ...visit, threadId: id, openingRevisionId: id });

const option = v.strictObject({
  id,
  label: v.exactOptional(shortName),
  subjectId: v.exactOptional(id),
  parentId: v.exactOptional(id),
});
const field = v.strictObject({
  id,
  name: shortName,
  source,
  canFilterEmpty: v.boolean(),
  options: v.pipe(v.array(option), v.minLength(1), v.maxLength(64)),
});
const directory = v.strictObject({
  realmId: id,
  coverage,
  subjects,
  supportsAnswerStatus: v.boolean(),
  fields: v.pipe(
    v.array(field),
    v.maxLength(8),
    v.check((fields) => fields.reduce((n, field) => n + field.options.length, 0) <= 64),
  ),
  discussions: v.pipe(
    v.array(
      v.strictObject({
        ...discussionOpening,
        id,
        title: v.nullable(v.pipe(v.string(), v.maxLength(1024))),
        choices: v.pipe(
          v.array(id),
          v.maxLength(32),
          v.check((keys) => new Set(keys).size === keys.length),
        ),
      }),
    ),
    v.maxLength(12),
  ),
  nextCursor: next,
});

/** A partial path or a repair slot cannot represent a visible filter or direct label. */
export function matchesPublicDirectory(
  value: unknown,
  realmId: string,
  query: PublicDiscussionClassificationsQuery,
): value is PublicDiscussionClassificationsPage {
  if (
    !v.is(directory, value) ||
    value.realmId !== realmId ||
    value.nextCursor === query.cursor ||
    (query.answerStatus && !value.supportsAnswerStatus) ||
    (query.questionsOnly && value.discussions.some((row) => !row.question))
  )
    return false;
  const targets = new Set(query.subjectId ? [query.subjectId] : []);
  const keys = new Set<string>();
  const fields = new Set<string>();
  for (const field of value.fields) {
    if (fields.has(field.id) || keys.has(field.id)) return false;
    fields.add(field.id);
    const options = new Map(field.options.map((item) => [item.id, item]));
    for (const item of field.options) {
      if (
        keys.has(item.id) ||
        fields.has(item.id) ||
        !!item.label === !!item.subjectId ||
        (field.source === 'approval' && !item.subjectId)
      )
        return false;
      keys.add(item.id);
      if (item.subjectId) targets.add(item.subjectId);
      let parent = item.parentId;
      const path = new Set([item.id]);
      while (parent) {
        const ancestor = options.get(parent);
        if (!ancestor || path.has(parent)) return false;
        path.add(parent);
        parent = ancestor.parentId;
      }
    }
  }
  if (
    query.filters?.split(',').some((key) => !keys.has(key)) ||
    (query.emptyFieldId && !value.fields.some((field) => field.id === query.emptyFieldId && field.canFilterEmpty))
  )
    return false;
  if (value.subjects.some((item) => !targets.delete(item.id) || !item.name.trim()) || targets.size) return false;
  return (
    new Set(value.discussions.map((row) => row.id)).size === value.discussions.length &&
    value.discussions.every((row) => row.choices.every((key) => keys.has(key)))
  );
}

const identity = { id, type: subjectType, name };
const linked = v.strictObject({
  realmId: id,
  coverage,
  types: v.pipe(v.array(subjectType), v.maxLength(6)),
  subjects: v.pipe(
    v.array(
      v.strictObject({ ...identity, minimumTopicCount: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(7)) }),
    ),
    v.maxLength(6),
  ),
  selection: v.nullable(v.strictObject(identity)),
  nextDirectoryCursor: next,
  nextThreadCursor: next,
  discussions: v.pipe(
    v.array(v.strictObject({ id, title: v.nullable(v.pipe(v.string(), v.maxLength(512))) })),
    v.maxLength(12),
  ),
});

export function matchesPublicSubjects(
  value: unknown,
  realmId: string,
  query: PublicDiscussionSubjectsQuery,
): value is PublicDiscussionSubjectsPage {
  return v.is(linked, value) && matchesSubjectSelection(value, realmId, query, 'public');
}

const labels = v.strictObject({
  realmId: id,
  threadId: id,
  openingRevisionId: id,
  labels: v.pipe(v.array(v.strictObject({ choiceId: id, fieldName: shortName, source, name })), v.maxLength(32)),
});
export function matchesPublicLabels(
  value: unknown,
  realmId: string,
  threadId: string,
  openingRevisionId: string,
): value is PublicDiscussionLabelsPage {
  return (
    v.is(labels, value) &&
    value.realmId === realmId &&
    value.threadId === threadId &&
    value.openingRevisionId === openingRevisionId &&
    new Set(value.labels.map((label) => label.choiceId)).size === value.labels.length
  );
}
