import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { ReaderContextSchema, ReaderProposalSchema, readerMatches, readerValid } from './agent-handoff-reader.ts';

const closed = { additionalProperties: false } as const;
const { answer, citations } = ReaderProposalSchema.properties;

export const ReaderChangeContextSchema = T.Object(
  {
    kind: T.Literal('reader-change'),
    earlier: ReaderContextSchema,
    current: ReaderContextSchema,
  },
  closed,
);

export const ReaderChangeProposalSchema = T.Object(
  { kind: T.Literal('reader-change'), answer, earlier: citations, current: citations },
  closed,
);

type Context = Static<typeof ReaderChangeContextSchema>;
type Proposal = Static<typeof ReaderChangeProposalSchema>;

export function readerChangeValid({ earlier, current }: Context) {
  const left = earlier.chapter;
  const right = current.chapter;
  return (
    readerValid(earlier) &&
    readerValid(current) &&
    left.catalogueId === right.catalogueId &&
    left.occurrenceId === right.occurrenceId &&
    left.publicationRevisionId !== right.publicationRevisionId &&
    left.bodyLanguage === right.bodyLanguage &&
    (left.targetRevisionId !== right.targetRevisionId || left.targetSha256 === right.targetSha256) &&
    (left.targetSha256 !== right.targetSha256 ||
      (earlier.position.passage === current.position.passage &&
        earlier.position.offset === current.position.offset &&
        earlier.text === current.text)) &&
    ('targetDocumentId' in left
      ? 'targetDocumentId' in right && left.targetDocumentId === right.targetDocumentId
      : 'targetPostId' in right && left.targetPostId === right.targetPostId)
  );
}

export function readerChangeMatches(context: Context, { answer, earlier, current }: Proposal) {
  return (
    readerChangeValid(context) &&
    readerMatches(context.earlier, { kind: 'reader', answer, citations: earlier }) &&
    readerMatches(context.current, { kind: 'reader', answer, citations: current })
  );
}

export function readerChangeInstructions(_context: Context) {
  return [
    'Recap or compare only context.earlier.text and context.current.text. Respect both excerpt boundaries. Never infer later events, missing passages, reasons for edits or changes elsewhere. Say when evidence is insufficient.',
    'Add "answer" (one nonblank plain line up to 1200 UTF-16 units), "earlier" and "current" (each an array of 1 to 4 exact citations, in order without overlap). Return no links, commands or other fields.',
    'Each citation is {"offset":0,"text":"exact words"}. Count UTF-16 units from zero separately in each excerpt, preserving spaces and punctuation. Do not add the passage offsets.',
  ].join('\n');
}
