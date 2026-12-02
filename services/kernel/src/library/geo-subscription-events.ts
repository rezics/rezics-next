import { Type } from 'typebox';

export const GEO_SUBSCRIPTION_CHANGED = 'com.rezics.library.geo-subscription.changed.v1';
export const GEO_SUBSCRIPTION_SOURCE_CHANGED = 'com.rezics.geo.subscription.source.changed.v1';

const id = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });

const source = { kind: Type.Union([Type.Literal('place'), Type.Literal('activity')]), targetId: id };
const version = Type.Union([id, Type.Null()]);

export const GEO_SUBSCRIPTION_EVENTS = {
  [GEO_SUBSCRIPTION_CHANGED]: Type.Object(
    {
      subscriptionId: id,
      revision: Type.Integer({ minimum: 1, maximum: 2147483647 }),
      state: Type.Union([Type.Literal('active'), Type.Literal('paused'), Type.Literal('deleted')]),
    },
    { additionalProperties: false },
  ),
  [GEO_SUBSCRIPTION_SOURCE_CHANGED]: Type.Union([
    Type.Object(source, { additionalProperties: false }),
    Type.Object({ ...source, beforeVersionId: version, afterVersionId: version }, { additionalProperties: false }),
  ]),
} as const;
