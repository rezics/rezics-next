import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { HOSTED_READING_POSITION_BLOCK_MAX } from './contract/hosted-reading.ts';
import { isHostedReadingBodyLanguage } from './hosted-reading-language.ts';
import { HOSTED_READING_UUID } from './hosted-reading-validate.ts';

export const PASSAGE_NOTEBOOK_FORMAT = 'https://rezics.com/formats/passage-notebook';
export const PASSAGE_NOTEBOOK_VERSION = 1;
export const PASSAGE_NOTEBOOK_MAX_ROWS = 128;
export const PASSAGE_NOTEBOOK_MAX_BYTES = 512 * 1024;

const nameLimit = 96;
const closed = { additionalProperties: false } as const;
const id = Type.String({ minLength: 36, maxLength: 36, pattern: HOSTED_READING_UUID.source });
const address = Type.Object(
  {
    catalogueId: id,
    publicationRevisionId: id,
    occurrenceId: id,
    bodyLanguage: Type.Optional(Type.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH })),
    targetPostId: id,
    targetRevisionId: id,
    targetSha256: Type.String({ minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' }),
    documentPosition: Type.Object(
      {
        blockId: Type.String({ minLength: 1, maxLength: HOSTED_READING_POSITION_BLOCK_MAX }),
        offset: Type.Literal(0),
      },
      closed,
    ),
  },
  closed,
);
const row = Type.Object(
  { sourceBookmarkId: id, name: Type.String({ minLength: 1, maxLength: nameLimit }), address },
  closed,
);

export const passageNotebookSchema = Type.Object(
  {
    format: Type.Literal(PASSAGE_NOTEBOOK_FORMAT),
    version: Type.Literal(PASSAGE_NOTEBOOK_VERSION),
    sourceAccountId: id,
    rows: Type.Array(row, { maxItems: PASSAGE_NOTEBOOK_MAX_ROWS }),
  },
  closed,
);
export type PassageNotebook = Static<typeof passageNotebookSchema>;

/** Validate decoded JSON and bound its compact UTF-8 representation. */
export function parsePassageNotebook(value: unknown): PassageNotebook | null {
  if (!Value.Check(passageNotebookSchema, value)) return null;

  const identities = new Set<string>();
  for (const { sourceBookmarkId, name, address } of value.rows) {
    const { catalogueId, publicationRevisionId, documentPosition } = address;
    const identity = `${catalogueId}/${publicationRevisionId}/${sourceBookmarkId}`;
    const { blockId } = documentPosition;
    if (
      identities.has(identity) ||
      (Object.hasOwn(address, 'bodyLanguage') && !isHostedReadingBodyLanguage(address.bodyLanguage)) ||
      blockId.length > HOSTED_READING_POSITION_BLOCK_MAX ||
      !blockId.isWellFormed() ||
      /[\u0000-\u001f\u007f]/.test(blockId) ||
      name !== name.trim() ||
      name.length > nameLimit ||
      !name.isWellFormed() ||
      /\p{Cc}/u.test(name)
    )
      return null;
    identities.add(identity);
  }
  return Buffer.byteLength(JSON.stringify(value), 'utf8') <= PASSAGE_NOTEBOOK_MAX_BYTES ? value : null;
}
