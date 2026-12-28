import { Type } from 'typebox';

export const ATLAS_CHANGED = 'com.rezics.atlas.changed.v1';

export const ATLAS_EVENTS = {
  [ATLAS_CHANGED]: Type.Object(
    { atlasId: Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' }) },
    { additionalProperties: false },
  ),
} as const;
