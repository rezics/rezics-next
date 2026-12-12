import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import type { Static } from 'typebox';
import { memoizedValue } from '../../../memoized.ts';
import type { DiscoveryUnionHit } from '../../discovery.ts';
import { MatchEvidenceSchema } from '../match-evidence-schema.ts';
import { admitIdentity, closed, evidenceOrDefault, id, unavailable } from './primitives.ts';

export function TemplateHitSchema() {
  return memoizedValue(TemplateHitSchema, () =>
    t.Object(
      {
        key: t.Object(
          {
            owner: t.Literal('templates'),
            kind: t.Literal('template'),
            route: t.Integer({ minimum: 0, maximum: 65535 }),
            id,
          },
          closed,
        ),
        summary: t.Object(
          {
            kind: t.Literal('template'),
            value: t.Object(
              {
                id,
                title: t.String({ minLength: 1, maxLength: 120 }),
                description: t.String({ maxLength: 2000 }),
                language: t.String({ maxLength: 35, pattern: '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$' }),
                tags: t.Array(t.String({ minLength: 1, maxLength: 48 }), { maxItems: 12 }),
                templateKind: t.Union([t.Literal('board'), t.Literal('document')]),
              },
              closed,
            ),
          },
          closed,
        ),
        matchEvidence: MatchEvidenceSchema,
      },
      closed,
    ),
  );
}

function check() {
  return memoizedValue(check, () => Compile(TemplateHitSchema()));
}

/** Never expose editor state, private attribution or the saved document through Search. */
export function admitTemplateHit(
  value: unknown,
): asserts value is Extract<DiscoveryUnionHit, { summary: { kind: 'template' } }> {
  const admitted = evidenceOrDefault(value);
  if (!check().Check(admitted)) unavailable();
  const hit = admitted as Static<ReturnType<typeof TemplateHitSchema>>;
  admitIdentity(hit);
  if (hit.matchEvidence.state !== 'unsupported') unavailable();
}
