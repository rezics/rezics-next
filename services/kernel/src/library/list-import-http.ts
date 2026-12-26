import { t } from 'elysia';
import { count, nullable, nullableText, object, strings, text, uuid } from './portability-schemas.ts';

export const disposition = strings('applied', 'skipped', 'stale', 'unsupported', 'failed');
export const scoreDisposition = strings('applied', 'skipped', 'stale', 'unsupported', 'failed', 'unavailable');
export const stopped = nullable(strings('deadline', 'cancelled'));
export const labelIdentity = object({ id: uuid, revision: count });
export const labelTarget = t.Union([object({ labelId: uuid, revision: count }), object({ name: text })]);
export const entryBaseline = nullable(object({ state: text, revision: count, incarnationId: nullableText }));

export const questionFields = {
  id: uuid,
  revision: count,
  label: text,
  meaning: nullableText,
  grain: strings('work', 'release', 'episode', 'character'),
  lifecycleState: strings('active', 'retired'),
};
export const scaleFields = { minimumUnits: t.Integer(), maximumUnits: t.Integer(), stepUnits: count };
export const voteGuard = object({
  version: t.Literal(1),
  question: object({ revision: count, lifecycleRevision: count }),
  subject: object({
    canonicalId: uuid,
    epochs: t.Array(object({ partition: count, epoch: text })),
    identity: t.Optional(
      object({
        version: t.Literal(1),
        requestedOriginalId: uuid,
        canonicalTerminalId: uuid,
        sourceIdentities: t.Array(text),
        sourceHomes: t.Array(count),
        controlLocators: t.Array(object({ partition: count, group: text })),
        evidence: text,
      }),
    ),
  }),
  ownVote: object({ state: strings('absent', 'present'), observation: text }),
});
