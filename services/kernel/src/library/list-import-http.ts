import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { count, nullable, nullableText, object, strings, text, uuid } from './portability-schemas.ts';

export function listImportSchemas() {
  return memoizedValue(listImportSchemas, buildListImportSchemas);
}

function buildListImportSchemas() {
  const disposition = strings('applied', 'skipped', 'stale', 'unsupported', 'failed');
  const scoreDisposition = strings('applied', 'skipped', 'stale', 'unsupported', 'failed', 'unavailable');
  const stopped = nullable(strings('deadline', 'cancelled'));
  const labelIdentity = object({ id: uuid, revision: count });
  const labelTarget = t.Union([object({ labelId: uuid, revision: count }), object({ name: text })]);
  const entryBaseline = nullable(object({ state: text, revision: count, incarnationId: nullableText }));

  const questionFields = {
    id: uuid,
    revision: count,
    label: text,
    meaning: nullableText,
    grain: strings('work', 'release', 'episode', 'character'),
    lifecycleState: strings('active', 'retired'),
  };
  const scaleFields = { minimumUnits: t.Integer(), maximumUnits: t.Integer(), stepUnits: count };
  const voteGuard = object({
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

  return {
    disposition,
    scoreDisposition,
    stopped,
    labelIdentity,
    labelTarget,
    entryBaseline,
    questionFields,
    scaleFields,
    voteGuard,
  };
}
