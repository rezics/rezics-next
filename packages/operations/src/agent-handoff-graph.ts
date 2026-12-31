import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const kind = T.Literal('graph');
const id = T.String({ minLength: 36, maxLength: 36, pattern: '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$' });
const line = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });
const count = T.Integer({ minimum: 0, maximum: 65535 });

// Always use the statement's forward direction, even when the reader followed an incoming branch.
const edge = T.Object(
  {
    from: id,
    fromLabel: line(512),
    property: T.String({ maxLength: 128, pattern: '^[a-zA-Z][a-zA-Z0-9_-]*:[a-zA-Z0-9_.-]+$' }),
    relation: line(256),
    to: id,
    toLabel: line(512),
    statementId: id,
    revision: T.Integer({ minimum: 1, maximum: 2147483647 }),
    release: T.String({ minLength: 71, maxLength: 71, pattern: '^sha256:[a-f0-9]{64}$' }),
    rank: T.Enum(['normal', 'preferred'] as const),
    qualifiers: count,
    citations: count,
  },
  closed,
);

export const GraphContextSchema = T.Object({ kind, edges: T.Array(edge, { minItems: 1, maxItems: 8 }) }, closed);

const issue = T.Object(
  {
    category: T.Enum(['omission', 'unknown', 'direction', 'conflict'] as const),
    text: line(480),
    sources: T.Array(T.Integer({ minimum: 1, maximum: 8 }), { minItems: 1, maxItems: 4 }),
  },
  closed,
);
export const GraphProposalSchema = T.Object({ kind, issues: T.Array(issue, { maxItems: 8 }) }, closed);

type Context = Static<typeof GraphContextSchema>;
type Proposal = Static<typeof GraphProposalSchema>;

function plain(text: string) {
  return (
    text.isWellFormed() &&
    !/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]|\/\/|\b(?:www\.|(?:https?|ftps?|mailto|file|javascript|data):)/iu.test(text)
  );
}

export function graphValid({ edges }: Context) {
  const labels = new Map<string, string>();
  function consistent(key: string, value: string) {
    if (!plain(value)) return false;
    if (!labels.has(key)) labels.set(key, value);
    return labels.get(key) === value;
  }
  return (
    JSON.stringify(edges).length <= 23000 &&
    new Set(edges.map(({ statementId }) => statementId)).size === edges.length &&
    edges.every(
      ({ from, fromLabel, to, toLabel, property, relation }) =>
        consistent(from, fromLabel) && consistent(to, toLabel) && consistent(property, relation),
    )
  );
}

export function graphMatches({ edges }: Context, { issues }: Proposal) {
  return issues.every(
    ({ text, category, sources }) =>
      plain(text) &&
      text.length <= 480 &&
      (category !== 'conflict' || sources.length >= 2) &&
      new Set(sources).size === sources.length &&
      sources.every((index) => index <= edges.length),
  );
}

export function graphInstructions({ edges }: Context) {
  return [
    'Prepare an evidence checklist for a reader of a partial relationship graph. Use only the selected public statements. Read from → relation → to. Match IDs, even when names repeat.',
    'Return "issues", an array of up to 8 objects with exactly "category", "text" and "sources". Return an empty array if there is nothing supported to check.',
    'Use "direction" to check the orientation, "conflict" for possible tension between at least two statements, "omission" for a gap worth investigating and "unknown" for evidence still needed.',
    'Write each text as a specific question or check, in one plain line of up to 480 UTF-16 code units. No URLs. Never guess, assert an error or invent links. Missing from this selection does not imply absent. Qualifiers and citations are counts only. A cycle or repeated label alone proves no conflict.',
    'Cite 1 to 4 distinct positions in edges for each issue, as integers in "sources" from 1 to ' +
      edges.length +
      '. Cite at least two for a conflict.',
  ].join('\n');
}
