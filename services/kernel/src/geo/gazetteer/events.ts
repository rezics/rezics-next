import { Type } from 'typebox';

export const PLACE_IMPORT_PROPOSED = 'com.rezics.geo.place.import-proposed.v1';
export const PLACE_BOUNDARY_PROPOSED = 'com.rezics.geo.place.boundary-proposed.v1';
export const PLACE_SELECTION_CHANGED = 'com.rezics.geo.subscription.source.changed.v1';

export const PLACE_EVENTS = {
  [PLACE_IMPORT_PROPOSED]: Type.Object(
    { subjectId: Type.String({ format: 'uuid' }), candidateId: Type.String({ format: 'uuid' }) },
    { additionalProperties: false },
  ),
  [PLACE_BOUNDARY_PROPOSED]: Type.Object(
    { subjectId: Type.String({ format: 'uuid' }), boundaryCandidateId: Type.String({ format: 'uuid' }) },
    { additionalProperties: false },
  ),
} as const;
