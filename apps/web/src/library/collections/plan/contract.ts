import { collectionTextIssue } from '../editor/collection-text-input';
import { COLLECTION_PLAN_LIMIT, type ReadingDestination } from '@rezics/operations/resource';
import * as v from 'valibot';

export const planLimit = COLLECTION_PLAN_LIMIT;
const id = v.pipe(v.string(), v.uuid());
const reference = v.strictObject({ id, statement: id });
const destination = v.pipe(
  v.strictObject({
    context: id,
    holderId: id,
    statement: id,
    series: v.exactOptional(reference),
    language: v.exactOptional(
      v.pipe(v.string(), v.regex(/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/)),
    ),
    languageStatement: v.exactOptional(id),
    origin: v.exactOptional(reference),
  }),
  v.check((value) => !!value.language === !!value.languageStatement),
);

export const itinerary = v.pipe(
  v.array(v.strictObject({ subjectId: id, destination })),
  v.minLength(1),
  v.maxLength(planLimit),
);

export type PlanEntry = { subjectId: string; destination: ReadingDestination };
export type ReadingStop = {
  chapterId: string;
  holderId: string;
  statementId: string;
  label: string;
  position?: string | undefined;
  volumeStatementId?: string | undefined;
  seriesId?: string | undefined;
  language?: { tag: string; statement: string };
  origin?: { id: string; statement: string } | undefined;
};

// The file carries only coordinates. Never trust imported labels, links, account data or claims of availability.
export const planFile = v.strictObject({ format: v.literal('rezics.reading-plan/1'), plan: itinerary });
export function entries(stops: readonly ReadingStop[], context: string): PlanEntry[] {
  return stops.map(({ chapterId, holderId, statementId, seriesId, volumeStatementId, language, origin }) => ({
    subjectId: chapterId,
    destination: {
      context,
      holderId,
      statement: statementId,
      ...(seriesId && volumeStatementId ? { series: { id: seriesId, statement: volumeStatementId } } : {}),
      ...(language ? { language: language.tag, languageStatement: language.statement } : {}),
      ...(origin ? { origin } : {}),
    },
  }));
}

const identity = { viewer: v.pipe(v.string(), v.nonEmpty(), v.maxLength(256)), idempotencyKey: id };
export const createPlanInput = v.strictObject({
  ...identity,
  title: v.pipe(
    v.string(),
    v.trim(),
    v.check((value) => !collectionTextIssue('title', value)),
  ),
  plan: itinerary,
});
const revision = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
export const readingChoice = v.picklist(['current', 'skip', 'done', 'clear']);
export type Choice = v.InferOutput<typeof readingChoice>;
export const markInput = v.pipe(
  v.strictObject({
    ...identity,
    collectionId: id,
    memberId: id,
    revision,
    readingRevision: revision,
    choice: readingChoice,
    continueAtMemberId: v.exactOptional(id),
  }),
  v.check(
    ({ choice, memberId, continueAtMemberId }) =>
      continueAtMemberId === undefined || (choice === 'done' && memberId !== continueAtMemberId),
  ),
);
export const previewInput = v.strictObject({ viewer: identity.viewer, plan: itinerary });
export const replaceInput = v.strictObject({
  ...identity,
  collectionId: id,
  memberId: id,
  revision,
  destination,
  note: v.nullable(
    v.pipe(
      v.string(),
      v.check((value) => !collectionTextIssue('note', value)),
    ),
  ),
});

export const planListInput = v.strictObject({
  viewer: identity.viewer,
  title: v.pipe(v.string(), v.maxLength(200)),
  cursor: v.nullable(v.pipe(v.string(), v.nonEmpty(), v.maxLength(4096))),
});
export const planDestinationInput = v.strictObject({ viewer: identity.viewer, collectionId: id });
export const appendInput = v.strictObject({
  ...identity,
  collectionId: id,
  revision: v.pipe(revision, v.minValue(1)),
  entry: v.strictObject({ subjectId: id, destination }),
});
