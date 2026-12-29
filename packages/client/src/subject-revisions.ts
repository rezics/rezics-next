import { MAX_SLOT_SELECTION } from '@rezics/definitions/contract';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import type { SubjectRevisionDetail } from './index.ts';

const closed = { additionalProperties: false };
const uuid = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
export const revisionNumber = t.Integer({ minimum: 1, maximum: 2147483647 });
const head = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const rank = t.Union([t.Literal('normal'), t.Literal('preferred'), t.Literal('deprecated')]);
const verdict = t.Union([t.Literal('accept'), t.Literal('reject'), t.Literal('abstain')]);
const slot = { property: t.String({ minLength: 1 }), context: uuid };
const candidate = {
  ...slot,
  candidate: uuid,
  reading: t.Object(
    {
      decision: t.Union([t.Null(), t.Object({ head, verdict, revision: revisionNumber }, closed)]),
      selected: t.Boolean(),
      rank: t.Union([t.Null(), rank]),
    },
    closed,
  ),
};
const terms = t.Array(
  t.Object(
    {
      field: t.Union([t.Literal('labels'), t.Literal('descriptions'), t.Literal('aliases')]),
      languages: t.Array(t.String()),
    },
    closed,
  ),
  { maxItems: 3 },
);
const detail = t.Object(
  {
    subject: uuid,
    revision: t.Object(
      { revision: revisionNumber, kind: t.String({ minLength: 1 }), release: t.String({ minLength: 1 }) },
      closed,
    ),
    change: t.Union([
      t.Object({ kind: t.Literal('record') }, closed),
      t.Object({ kind: t.Literal('terms'), fields: terms }, closed),
      t.Object({ kind: t.Literal('candidate'), ...candidate }, closed),
      t.Object({ kind: t.Literal('decision'), ...candidate, head, verdict }, closed),
      t.Object(
        {
          kind: t.Literal('adoption'),
          ...slot,
          head,
          mode: t.Union([t.Literal('inherit'), t.Literal('replace'), t.Literal('suppress')]),
          selection: t.Array(t.Object({ candidate: uuid, rank }, closed), { maxItems: MAX_SLOT_SELECTION }),
        },
        closed,
      ),
    ]),
  },
  closed,
);

/** Exclude source inputs and retain only the field/language hints disclosed for this revision. */
export function subjectRevisionSummary({
  revision,
  kind,
  terms: hints,
}: {
  revision: number;
  kind: string;
  terms?: unknown;
}) {
  if (kind === 'terms' && Value.Check(terms, hints) && hints.length && hints.every(({ languages }) => languages.length))
    return { revision, kind, terms: hints };
  return { revision, kind };
}

/** Accept only the producer's closed explanation for this address. Never reconstruct a withheld change. */
export function exactSubjectRevision(
  data: unknown,
  subjectId: string,
  revision: number,
): SubjectRevisionDetail | undefined {
  if (Value.Check(detail, data) && data.subject === subjectId && data.revision.revision === revision) return data;
}
