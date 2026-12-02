import * as v from 'valibot';

export const GEO_SUBSCRIPTION_LIMIT = 20;
export const GEO_SUBSCRIPTION_RADIUS_LIMIT_METERS = 100_000;

export const geoSubscriptionId = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
);
const longitude = v.pipe(v.number(), v.finite(), v.minValue(-180), v.maxValue(180));
const latitude = v.pipe(v.number(), v.finite(), v.minValue(-90), v.maxValue(90));
const radius = v.pipe(v.number(), v.finite(), v.minValue(1), v.maxValue(GEO_SUBSCRIPTION_RADIUS_LIMIT_METERS));
const state = v.picklist(['active', 'paused']);
const revision = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2_147_483_647));
const time = v.pipe(v.string(), v.isoTimestamp());

export const geoSubscriptionCondition = v.variant('kind', [
  v.strictObject({ kind: v.literal('area'), areaSubjectId: geoSubscriptionId }),
  v.strictObject({ kind: v.literal('radius'), center: v.strictTuple([longitude, latitude]), radiusMeters: radius }),
]);

export const geoSubscription = v.strictObject({
  id: geoSubscriptionId,
  condition: geoSubscriptionCondition,
  state,
  revision,
  createdAt: time,
  updatedAt: time,
  enrolledAt: v.nullable(time),
});

export const geoSubscriptionList = v.strictObject({
  subscriptions: v.pipe(v.array(geoSubscription), v.maxLength(GEO_SUBSCRIPTION_LIMIT)),
});

export const geoSubscriptionCommand = v.variant('kind', [
  v.strictObject({ kind: v.literal('create'), condition: geoSubscriptionCondition }),
  v.strictObject({
    kind: v.literal('edit'),
    id: geoSubscriptionId,
    expectedRevision: revision,
    condition: geoSubscriptionCondition,
  }),
  v.strictObject({ kind: v.literal('state'), id: geoSubscriptionId, expectedRevision: revision, state }),
  v.strictObject({ kind: v.literal('delete'), id: geoSubscriptionId, expectedRevision: revision }),
]);

export const geoSubscriptionReceipt = v.strictObject({
  id: geoSubscriptionId,
  revision,
  state: v.picklist(['active', 'paused', 'deleted']),
});

export type GeoSubscription = v.InferOutput<typeof geoSubscription>;
export type GeoSubscriptionCondition = v.InferOutput<typeof geoSubscriptionCondition>;
export type GeoSubscriptionCommand = v.InferOutput<typeof geoSubscriptionCommand>;

export function parseGeoSubscriptionId(value: unknown): string | undefined {
  const parsed = v.safeParse(geoSubscriptionId, value);
  return parsed.success ? parsed.output : undefined;
}
