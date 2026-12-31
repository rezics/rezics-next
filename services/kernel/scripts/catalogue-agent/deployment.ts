import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { catalogueReviewProfile } from '../../../auth/scripts/website-composition.ts';
import { routeOf } from '../../src/route/contract.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';

export { catalogueReviewClient } from '../../../auth/scripts/website-composition.ts';
export const profile = catalogueReviewProfile;
const closed = { additionalProperties: false };
const uuid = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const target = t.Object({
  subject: uuid,
  property: t.String({ pattern: '^[a-z][a-z0-9_]*:[A-Za-z0-9_.-]+$', maxLength: 256 }),
}, closed);
const manifest = t.Object({
  client: t.Literal(profile.clientId),
  installation: uuid,
  generation: uuid,
  operator: uuid,
  editor: uuid,
  targets: t.Array(target, { minItems: 1, maxItems: 32 }),
}, closed);

export type Target = Static<typeof target>;
export type Deployment = Static<typeof manifest>;

export function requireReview(condition: unknown): asserts condition {
  if (!condition) throw new Error('Catalogue review unavailable');
}

/** A private, installed batch. Never accept it from the job channel. */
export function deployment(raw: string | undefined): Deployment {
  requireReview(raw && Buffer.byteLength(raw) <= 16_384);
  const value: unknown = JSON.parse(raw);
  requireReview(Value.Check(manifest, value));
  requireReview(
    value.operator !== value.editor &&
    routeOf(value.operator) !== null &&
    routeOf(value.editor) !== null &&
    value.targets.every(({ subject }) => routeOf(subject) !== null) &&
    new Set(value.targets.map(({ subject, property }) => subject + '/' + property)).size === value.targets.length,
  );
  return value;
}

export function signingKey(value: string | undefined): KeyRing {
  requireReview(value && value.length === 43);
  const key = Buffer.from(value, 'base64url');
  requireReview(key.length === 32 && key.toString('base64url') === value);
  return { current: 1, keys: new Map([[1, key]]) };
}
