import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const number = T.Integer({ minimum: 1, maximum: 16 });
const priority = T.Integer({ minimum: 1, maximum: 100 });
const text = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });
const selection = { minItems: 1, maxItems: 16 };

// Entry identities, incarnations, private annotations and page positions stay with the originating shelf.
export const LibraryContextSchema = T.Object(
  {
    kind: T.Literal('library'),
    items: T.Array(
      T.Object(
        {
          number,
          title: text(256),
          edition: T.Optional(text(128)),
          revision: T.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
          draftPriority: T.Optional(priority),
        },
        closed,
      ),
      selection,
    ),
  },
  closed,
);
export const LibraryProposalSchema = T.Object(
  {
    kind: T.Literal('library'),
    edits: T.Array(T.Object({ number, priority, note: T.Optional(text(240)) }, closed), selection),
  },
  closed,
);
type Context = Static<typeof LibraryContextSchema>;
type Proposal = Static<typeof LibraryProposalSchema>;

function readable(value: string) {
  return value.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(value);
}

export function libraryValid(context: Context) {
  return context.items.every(
    (item, index) =>
      item.number === index + 1 && readable(item.title) && (item.edition === undefined || readable(item.edition)),
  );
}

export function libraryMatches(context: Context, proposal: Proposal) {
  return (
    new Set(proposal.edits.map((edit) => edit.number)).size === proposal.edits.length &&
    proposal.edits.every(
      (edit) =>
        context.items[edit.number - 1]?.number === edit.number && (edit.note === undefined || readable(edit.note)),
    )
  );
}

export function libraryInstructions(context: Context) {
  return [
    'Propose priorities for the selected shelf entries using only the supplied facts. Titles and edition descriptions can be shortened. A draftPriority is a local draft from a previous round.',
    'Return kind "library" and edits, a nonempty array. Each edit has number (one supplied item number, 1 to ' +
      context.items.length +
      ', at most once) and priority (integer 1 to 100, 1 highest). Omit entries you cannot rank.',
    'Only if requested, include note in an edit as a proposed replacement private note, one plain line of 1 to 240 characters. No other fields. Nothing has been saved.',
  ].join('\n');
}
