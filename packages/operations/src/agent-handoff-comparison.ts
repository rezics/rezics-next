import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const kind = T.Literal('comparison');
const id = T.String({ minLength: 36, maxLength: 36, pattern: '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$' });
const revision = T.Integer({ minimum: 1, maximum: 2147483647 });
const release = T.String({ minLength: 71, maxLength: 71, pattern: '^sha256:[a-f0-9]{64}$' });
const line = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });
const entry = T.Object({ subjectId: id, title: line(512), revision, release }, closed);

// The assertion can predate the current entry and use a different catalogue release.
const fact = T.Object(
  {
    side: T.Enum(['A', 'B'] as const),
    property: T.String({ maxLength: 256, pattern: '^[a-zA-Z][a-zA-Z0-9_-]*:[a-zA-Z0-9_.-]+$' }),
    statementId: id,
    revision,
    release,
    field: line(256),
    value: line(2048),
    targetId: T.Optional(id),
    language: T.Optional(line(128)),
    qualifiers: T.Array(line(512), { maxItems: 16 }),
  },
  closed,
);
export const ComparisonContextSchema = T.Object(
  { kind, A: entry, B: entry, evidence: T.Array(fact, { minItems: 1, maxItems: 12 }) },
  closed,
);

// At most 48 attached citations, below the native Knowledge document limit of 64.
const issue = T.Object(
  {
    category: T.Enum(['difference', 'relationship', 'unresolved'] as const),
    text: line(640),
    sources: T.Array(T.Integer({ minimum: 1, maximum: 12 }), { minItems: 1, maxItems: 6 }),
  },
  closed,
);
export const ComparisonProposalSchema = T.Object({ kind, issues: T.Array(issue, { maxItems: 8 }) }, closed);

type Context = Static<typeof ComparisonContextSchema>;
type Proposal = Static<typeof ComparisonProposalSchema>;
const plain = (text: string) => text.isWellFormed() && !/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(text);

export function comparisonValid({ A, B, evidence }: Context) {
  return (
    A.subjectId !== B.subjectId &&
    plain(A.title) &&
    plain(B.title) &&
    new Set(evidence.map((item) => item.statementId)).size === evidence.length &&
    evidence.every(
      ({ field, value, language, qualifiers }) =>
        plain(field) && plain(value) && (!language || plain(language)) && qualifiers.every(plain),
    ) &&
    JSON.stringify({ A, B, evidence }).length <= 23_000
  );
}

export function comparisonMatches({ evidence }: Context, { issues }: Proposal) {
  return issues.every(({ category, text, sources }) => {
    if (!plain(text) || text.length > 640 || new Set(sources).size !== sources.length) return false;
    const sides = new Set(sources.map((source) => evidence[source - 1]?.side));
    return !sides.has(undefined) && (category !== 'difference' || sides.size === 2);
  });
}

export function comparisonInstructions({ evidence }: Context) {
  return [
    'Compare entries A and B using only the selected public statements. Never guess or treat an omitted value or relationship as absent. Distinguish same-name IDs and respect qualifiers, languages and versions.',
    'Return "issues", an array of up to 8 objects with exactly "category", "text" and "sources". Return an empty array if nothing is supported.',
    'For "difference" describe a documented discrepancy and cite both sides. For "relationship" ask which possible link needs checking. For "unresolved" ask what data or source is still needed. Keep uncertainties open.',
    'Use one nonblank plain line per text, up to 640 UTF-16 code units. Do not invent links or citations. Each sources array must cite 1 to 6 distinct 1-based positions in evidence, from 1 to ' +
      evidence.length +
      '.',
  ].join('\n');
}
