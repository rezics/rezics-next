import { Type } from 'typebox';

export const FOOTPRINT_CHANGED = 'com.rezics.footprint.changed.v1';

export const FOOTPRINT_EVENTS = {
  [FOOTPRINT_CHANGED]: Type.Object(
    {
      id: Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' }),
    },
    { additionalProperties: false },
  ),
};
