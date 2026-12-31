import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const kind = T.Enum(['studio', 'notes'] as const);
const text = T.String({ minLength: 1, maxLength: 4000 });
const version = T.String({ minLength: 36, maxLength: 36, pattern: '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$' });

export const PassageContextSchema = T.Object(
  {
    kind,
    baseVersion: T.Union([version, T.Null()]),
    draft: T.Boolean(),
    parts: T.Array(text, { minItems: 1, maxItems: 20 }),
  },
  closed,
);
export const PassageProposalSchema = T.Object(
  {
    kind,
    edits: T.Array(T.Object({ part: T.Integer({ minimum: 1, maximum: 20 }), text }, closed), {
      minItems: 1,
      maxItems: 20,
    }),
  },
  closed,
);
type Context = Static<typeof PassageContextSchema>;
type Proposal = Static<typeof PassageProposalSchema>;
const plain = (part: string) => part.isWellFormed() && !/[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(part);

export function passageValid({ parts, baseVersion, draft }: Context) {
  return (
    (draft || baseVersion !== null) &&
    parts.every(plain) &&
    parts.some((part) => part.trim()) &&
    parts.reduce((length, part) => length + part.length, 0) <= 4000
  );
}

export function passageMatches({ parts, kind }: Context, proposal: Proposal) {
  const used = new Set<number>();
  let size = parts.reduce((length, part) => length + part.length, 0);
  for (const { part, text } of proposal.edits) {
    const before = parts[part - 1];
    if (!before || used.has(part) || !text.trim() || before === text || !plain(text)) return false;
    used.add(part);
    size += text.length - before.length;
  }
  return kind === proposal.kind && size <= 4000;
}

export function passageInstructions() {
  return [
    'Edit only the selected passage. Add "edits" as an array of {"part":1,"text":"replacement"} objects.',
    'Each part is one selected text run. Use its 1-based position once. Omit unchanged runs. Keep spaces at the edges, language and formatting boundaries.',
    'Supply at least one change. Use nonblank single-line plain text. The whole selection after edits can contain at most 4000 UTF-16 code units.',
  ].join('\n');
}
