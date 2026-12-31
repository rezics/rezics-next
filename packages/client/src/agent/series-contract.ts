import { readingLanguageSchema } from '@rezics/operations/reading-choice';
import { Type as t, type Static } from 'typebox';
import { closed, id, limit } from '../reading-sources/page.ts';
import { revisionNumber } from '../subject-revisions.ts';

export const membership = 'wdt:P179';
export const exampleOf = 'schema:exampleOfWork';
const release = t.String({ pattern: '^sha256:[0-9a-f]{64}$' });
export const seriesIdentity = t.Object({ subjectId: id, revision: revisionNumber, release }, closed);

// Match SelectedFact. A statement's revision and release are independent of its holder's current head.
function fact<P extends string>(property: P) {
  return t.Object(
    {
      kind: t.Literal('fact'),
      subjectId: id,
      property: t.Literal(property),
      statementId: id,
      revision: revisionNumber,
      release,
    },
    closed,
  );
}
const location = {
  work: fact(membership),
  position: t.String({ pattern: '^(?:[+-]?[0-9]+(?:[.][0-9]+)?|~)$', maxLength: 1500 }),
};
export const placement = t.Object(location, closed);
export const editionFact = fact(exampleOf);
export const seriesItem = t.Object({ ...location, edition: t.Optional(editionFact) }, closed);
const proposal = {
  series: seriesIdentity,
  items: t.Array(seriesItem, { minItems: 1, maxItems: limit, uniqueItems: true }),
};
export const seriesFormat = 'rezics.series-review/1';
export const SeriesProposalSchema = t.Object({ format: t.Literal(seriesFormat), ...proposal }, closed);

const personal = {
  language: readingLanguageSchema,
  includeLibrary: t.Literal(true, {
    description: 'With permission, check only the selected series against my Library.',
  }),
};
export const nativeLimit = 8192;
export const seriesOrderCursor = t.String({ pattern: '^[0-9a-f]{64}:', minLength: 66, maxLength: nativeLimit + 65 });
export const seriesProposalInput = t.Object(
  { ...personal, ...proposal, cursor: t.Optional(seriesOrderCursor) },
  closed,
);
export const seriesWindowInput = t.Object(
  { ...personal, seriesId: id, cursor: t.Optional(t.String({ minLength: 1, maxLength: 32768 })) },
  closed,
);
export type SeriesIdentity = Static<typeof seriesIdentity>;
export type SeriesPlacement = Static<typeof placement>;
export type SeriesItem = Static<typeof seriesItem>;
export type SeriesProposal = Static<typeof SeriesProposalSchema>;
export type SeriesWindow = Static<typeof seriesWindowInput>;

export function selectedSubject({ edition, work }: SeriesItem) {
  return (edition ?? work).subjectId;
}

export function volumeNumber({ position }: SeriesPlacement) {
  // Keep native seeks for decimals and unnumbered books, but never infer an ordinal from them.
  return /^[1-9][0-9]{0,3}$/.test(position) ? Number(position) : null;
}
