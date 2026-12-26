import type { KernelClient } from '@rezics/client';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { reportRuleRefSchema } from './rule-ref';

type ReportPost = Parameters<KernelClient['reports']['post']>[0];
export type ReportTarget = ReportPost['target'];
export type ManuscriptSelection = NonNullable<ReportPost['manuscript']>;
export type ReportDraft = ReportPost & { idempotencyKey: string };
export type ReportResult =
  | { ok: true; reportId: string }
  | {
      ok: false;
      reason:
        | 'closed'
        | 'forbidden'
        | 'invalid'
        | 'profile-unavailable'
        | 'rule-unavailable'
        | 'rate-limited'
        | 'unavailable';
      retryAfter?: number;
    };

const uuid = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i));
const hostedId = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
);
const digest = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const manuscript = v.strictObject({
  catalogueId: hostedId,
  sha256: digest,
  publicationId: v.exactOptional(hostedId),
  occurrenceId: v.exactOptional(hostedId),
  language: v.exactOptional(
    v.pipe(
      v.string(),
      v.check((tag) => canonicalLanguageKey(tag) === tag),
    ),
  ),
});

function matchesManuscript(documentId: string, revisionId: string, selection: v.InferOutput<typeof manuscript>) {
  const { catalogueId, publicationId, occurrenceId, language } = selection;
  const sameRoute = (id: string) => id.slice(24, 28) === catalogueId.slice(24, 28);
  if (!sameRoute(documentId) || !sameRoute(revisionId)) return false;
  if (documentId === catalogueId)
    return publicationId === undefined && occurrenceId === undefined && language === undefined;
  return !!publicationId && !!occurrenceId && sameRoute(publicationId) && sameRoute(occurrenceId);
}

/** Only a public opening may omit a release. Content rechecks chapter membership and disclosure. */
export function parseManuscriptSelection(
  documentId: string,
  revisionId: string | undefined,
  input: unknown,
): ManuscriptSelection | null {
  const result = v.safeParse(manuscript, input);
  if (!result.success || !v.is(hostedId, documentId) || !v.is(hostedId, revisionId)) return null;
  return matchesManuscript(documentId, revisionId, result.output) ? result.output : null;
}

const common = {
  reason: v.picklist(['off_topic', 'inappropriate', 'spam', 'illegal', 'other']),
  evidence: v.exactOptional(v.pipe(v.string(), v.maxLength(4096))),
  botToken: v.pipe(v.string(), v.minLength(1), v.maxLength(2048)),
  idempotencyKey: v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)),
};
const contribution = {
  ...common,
  target: v.strictObject({ kind: v.picklist(['thread', 'post']), id: uuid }),
  revisionId: v.exactOptional(uuid),
};
const report = v.union([
  v.strictObject(contribution),
  v.strictObject({ ...contribution, reason: v.literal('realm_rule'), ruleRef: reportRuleRefSchema }),
  v.strictObject({ ...common, target: v.strictObject({ kind: v.picklist(['subject', 'realm']), id: uuid }) }),
  v.strictObject({
    ...common,
    target: v.strictObject({ kind: v.literal('account'), id: uuid }),
    profileVersion: digest,
  }),
  v.strictObject({
    ...common,
    target: v.strictObject({ kind: v.literal('manuscript'), id: hostedId }),
    revisionId: hostedId,
    manuscript,
  }),
]);

export function validateReport(input: unknown): ReportDraft {
  const result = v.safeParse(report, input);
  if (!result.success) throw new Error('Invalid report');
  const data = result.output;
  if (
    ((data.reason === 'illegal' || data.reason === 'other') && !data.evidence?.trim()) ||
    ('manuscript' in data && !matchesManuscript(data.target.id, data.revisionId, data.manuscript))
  )
    throw new Error('Invalid report');
  return data;
}
