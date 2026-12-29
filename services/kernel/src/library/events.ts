import { YEARLY_GOAL_METRICS } from '@rezics/progress/limits';
import { memoizedValue } from '../memoized.ts';
import { COLLECTION_TARGET_FAMILIES } from '@rezics/operations/resource';
import { Type } from 'typebox';

export const PASSAGE_BOOKMARK_CHANGED_EVENT = 'com.rezics.library.passage-bookmarks.changed.v1';
export const READING_DAY_CHANGED_EVENT = 'com.rezics.library.reading-day.changed.v1';

export const COLLECTION_PUBLICATION_REQUESTED = 'com.rezics.library.collection.publication-requested.v1';

const id = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });

function yearlyGoalChangedEvent() {
  return memoizedValue(yearlyGoalChangedEvent, () =>
    Type.Object(
      {
        year: Type.Integer({ minimum: 1, maximum: 9999 }),
        metric: Type.Union(YEARLY_GOAL_METRICS.map((metric) => Type.Literal(metric))),
        revision: Type.String({ pattern: '^[1-9][0-9]{0,18}$' }),
      },
      { additionalProperties: false },
    ),
  );
}

function memberChangedEvent() {
  return memoizedValue(memberChangedEvent, () =>
    Type.Object(
      {
        collectionId: id,
        memberId: id,
        target: Type.Union([
          Type.Object(
            { family: Type.Union(COLLECTION_TARGET_FAMILIES.map((family) => Type.Literal(family))), id },
            { additionalProperties: false },
          ),
          Type.Object(
            { family: Type.Literal('subject'), id, subjectOwner: Type.Literal('library') },
            { additionalProperties: false },
          ),
        ]),
      },
      { additionalProperties: false },
    ),
  );
}

/** Closed library events. Private updates identify the changed item without exposing its state. Collection events carry the collection id; a member fact carries its occurrence and native target. */
export const LIBRARY_EVENTS = {
  'com.rezics.library.collection.designation.changed.v1': Type.Object(
    { targetId: id, catalogue: Type.Boolean() },
    { additionalProperties: false },
  ),
  'com.rezics.library.reading-feedback.changed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.reading-totals.changed.v1': Type.Object(
    { subjectId: id, partition: Type.Integer({ minimum: 0, maximum: 4095 }) },
    { additionalProperties: false },
  ),
  'com.rezics.library.reading-totals.applied.v1': Type.Object({ subjectId: id }, { additionalProperties: false }),
  'com.rezics.library.reading-declaration.changed.v1': Type.Object(
    { subjectId: id, revision: id },
    { additionalProperties: false },
  ),
  'com.rezics.library.bangumi.changed.v1': Type.Object(
    { operation: Type.String({ minLength: 1, maxLength: 32 }) },
    { additionalProperties: false },
  ),
  'com.rezics.library.export.requested.v1': Type.Object({ exportId: id }, { additionalProperties: false }),
  'com.rezics.library.anilist.changed.v1': Type.Object({ importId: id }, { additionalProperties: false }),
  'com.rezics.library.personal-import.changed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.bulk.confirmed.v1': Type.Object({ operationId: id }, { additionalProperties: false }),
  'com.rezics.library.bulk.changed.v1': Type.Object({ operationId: id }, { additionalProperties: false }),
  'com.rezics.library.collection.order-repair.advanced.v1': Type.Object(
    { collectionId: id, repairId: id, step: Type.Integer({ minimum: 0 }) },
    { additionalProperties: false },
  ),
  'com.rezics.library.follow-count.applied.v1': Type.Object({ targetId: id }, { additionalProperties: false }),
  'com.rezics.library.follow-count.withdrawn.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.shelf-maintenance.advanced.v1': Type.Object({ accountId: id }, { additionalProperties: false }),
  // Native custody retires up to 80 holds, or up to 79 holds and the receipt and capture.
  'com.rezics.library.collection.retention-purged.v1': Type.Object(
    { collectionId: id, deletionId: id, removed: Type.Integer({ minimum: 1, maximum: 81 }) },
    { additionalProperties: false },
  ),
  'com.rezics.library.type-preparation.changed.v1': Type.Object({ preparationId: id }, { additionalProperties: false }),
  get 'com.rezics.library.yearly-goal.changed.v1'() {
    return yearlyGoalChangedEvent();
  },
  [PASSAGE_BOOKMARK_CHANGED_EVENT]: Type.Object({}, { additionalProperties: false }),
  [READING_DAY_CHANGED_EVENT]: Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.fic.changed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.reading-match.changed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.resource.changed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.collection.reading.changed.v1': Type.Object(
    { collectionId: id },
    { additionalProperties: false },
  ),
  'com.rezics.library.hosted-reading.changed.v1': Type.Object(
    { subjectId: id, revision: Type.String({ pattern: '^[1-9][0-9]{0,18}$' }) },
    { additionalProperties: false },
  ),
  'com.rezics.library.account-graph.purged.v1': Type.Object(
    {
      accountId: id,
      kind: Type.String({ minLength: 1, maxLength: 64 }),
      removed: Type.Integer({ minimum: 0, maximum: 100 }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.library.pin.updated.v1': Type.Object({ collectionId: id }, { additionalProperties: false }),
  'com.rezics.library.account-facts.purged.v1': Type.Object(
    {
      accountId: id,
      kind: Type.Union([
        Type.Literal('entry'),
        Type.Literal('copy'),
        Type.Literal('follow'),
        Type.Literal('geo_subscription'),
        Type.Literal('published_log'),
      ]),
      examined: Type.Integer({ minimum: 0, maximum: 100 }),
      removed: Type.Integer({ minimum: 0, maximum: 100 }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.library.subject.listed.v1': Type.Object({ subjectId: id }, { additionalProperties: false }),
  'com.rezics.library.follow.audience.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.follow.updated.v1': Type.Object({ targetId: id }, { additionalProperties: false }),
  'com.rezics.library.entry.updated.v1': Type.Object({ subjectId: id }, { additionalProperties: false }),
  'com.rezics.library.entry.annotations.updated.v1': Type.Object({ subjectId: id }, { additionalProperties: false }),
  'com.rezics.library.entry.source-observation.admitted.v1': Type.Object(
    { subjectId: id },
    { additionalProperties: false },
  ),
  'com.rezics.library.entry.source-observation.corrected.v1': Type.Object(
    { subjectId: id },
    { additionalProperties: false },
  ),
  'com.rezics.library.entry.purged.v1': Type.Object({ deletionId: id }, { additionalProperties: false }),
  'com.rezics.library.entry.deleted.v1': Type.Object({ subjectId: id }, { additionalProperties: false }),
  'com.rezics.library.label.retention-purged.v1': Type.Object({ labelId: id }, { additionalProperties: false }),
  'com.rezics.library.label.changed.v1': Type.Object({ labelId: id }, { additionalProperties: false }),
  'com.rezics.library.label.consolidation.changed.v1': Type.Object(
    { confirmationId: id },
    { additionalProperties: false },
  ),
  'com.rezics.library.progress_session.updated.v1': Type.Object({ sessionId: id }, { additionalProperties: false }),
  'com.rezics.library.copy.updated.v1': Type.Object({ copyId: id }, { additionalProperties: false }),
  'com.rezics.library.copy.deleted.v1': Type.Object({ copyId: id }, { additionalProperties: false }),
  'com.rezics.library.copy-loan.changed.v1': Type.Object({ loanId: id }, { additionalProperties: false }),
  'com.rezics.library.published_log.updated.v1': Type.Object({ logId: id }, { additionalProperties: false }),
  'com.rezics.library.published_log.purged.v1': Type.Object({ logId: id }, { additionalProperties: false }),
  'com.rezics.library.published_log.deleted.v1': Type.Object({ logId: id }, { additionalProperties: false }),
  'com.rezics.library.collection.updated.v1': Type.Object({ collectionId: id }, { additionalProperties: false }),
  [COLLECTION_PUBLICATION_REQUESTED]: Type.Object(
    { collectionId: id, publicationId: id },
    { additionalProperties: false },
  ),
  // Native receipt envelopes carry no Collection or curator identifiers.
  'com.rezics.library.collection.source-capture-completed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.collection.publication-staging-sealed.v1': Type.Object({}, { additionalProperties: false }),
  'com.rezics.library.collection.deleted.v1': Type.Object({ collectionId: id }, { additionalProperties: false }),
  'com.rezics.library.collection.output.reclaimed.v1': Type.Object(
    { collectionId: id, generation: id, removed: Type.Integer({ minimum: 1, maximum: 100 }) },
    { additionalProperties: false },
  ),
  get 'com.rezics.library.collection.member.changed.v1'() {
    return memberChangedEvent();
  },
  'com.rezics.library.collection.member.purged.v1': Type.Object(
    { memberId: id, deletionId: id },
    { additionalProperties: false },
  ),
  'com.rezics.library.collection.listing.changed.v1': Type.Object(
    { collectionId: id },
    { additionalProperties: false },
  ),
} as const;
