import { Type } from 'typebox';

export const FOOTPRINT_EVENTS = {
  'com.rezics.footprint.changed.v1': Type.Object(
    {
      id: Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' }),
    },
    { additionalProperties: false },
  ),
};
