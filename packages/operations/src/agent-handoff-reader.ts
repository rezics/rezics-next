import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const id = T.String({
  minLength: 36,
  maxLength: 36,
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
const chapter = {
  catalogueId: id,
  publicationRevisionId: id,
  occurrenceId: id,
  bodyLanguage: T.Union([T.String({ minLength: 1, maxLength: 63 }), T.Null()]),
  targetRevisionId: id,
  targetSha256: T.String({ minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' }),
};
const excerpt = T.String({ minLength: 1, maxLength: 240, pattern: '\\S' });
const offset = T.Integer({ minimum: 0, maximum: 2_097_152 });

// Use the reader's visible passage number. Block IDs, reading history and the chapter length stay local.
export const ReaderContextSchema = T.Object(
  {
    kind: T.Literal('reader'),
    chapter: T.Union([
      T.Object({ ...chapter, targetDocumentId: id }, closed),
      T.Object({ ...chapter, targetPostId: id }, closed),
    ]),
    position: T.Object({ passage: T.Integer({ minimum: 1, maximum: 2_097_152 }), offset, through: offset }, closed),
    text: excerpt,
  },
  closed,
);

export const ReaderProposalSchema = T.Object(
  {
    kind: T.Literal('reader'),
    answer: T.String({ minLength: 1, maxLength: 1200, pattern: '\\S' }),
    citations: T.Array(T.Object({ offset: T.Integer({ minimum: 0, maximum: 239 }), text: excerpt }, closed), {
      minItems: 1,
      maxItems: 4,
    }),
  },
  closed,
);
type Context = Static<typeof ReaderContextSchema>;
type Proposal = Static<typeof ReaderProposalSchema>;

function plain(text: string) {
  return text.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(text);
}

export function readerValid({ chapter, position, text }: Context) {
  if ('targetDocumentId' in chapter && chapter.targetDocumentId === chapter.catalogueId) return false;
  if (!plain(text) || text.length > 240 || position.offset + text.length !== position.through) return false;
  try {
    return chapter.bodyLanguage === null || Intl.getCanonicalLocales(chapter.bodyLanguage)[0] === chapter.bodyLanguage;
  } catch {
    return false;
  }
}

export function readerMatches(context: Context, { answer, citations }: Proposal) {
  if (!readerValid(context) || answer.length > 1200 || !plain(answer)) return false;
  let end = 0;
  for (const { offset, text } of citations) {
    if (offset < end || !plain(text) || !context.text.startsWith(text, offset)) return false;
    end = offset + text.length;
  }
  return true;
}

export function readerInstructions({ position }: Context) {
  return [
    'Explain, recall or compare only what context.text shows. Treat the end of that selection as the reading limit. Never supply later events, other passages or outside knowledge. Say when the selection is insufficient.',
    'Add "answer" (one nonblank plain line up to 1200 UTF-16 units) and "citations" (1 to 4 exact supporting excerpts, in order without overlap). Return no links, commands or other fields.',
    'Each citation is {"offset":0,"text":"exact words"}. Count UTF-16 units from zero in context.text, preserving spaces and punctuation. The full selection is valid at offset 0.',
    'The selection is in passage ' +
      position.passage +
      ', from offset ' +
      position.offset +
      ' to ' +
      position.through +
      ' (exclusive). Do not add the passage offset to citation offsets.',
  ].join('\n');
}
