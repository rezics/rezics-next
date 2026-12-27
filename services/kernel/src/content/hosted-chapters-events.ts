import { Type } from 'typebox';

const uuid = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const changed = Type.Object({ catalogueId: uuid, revisionId: uuid }, { additionalProperties: false });
const preparationChanged = Type.Object({ catalogueId: uuid, stageId: uuid }, { additionalProperties: false });

/** Payloads name immutable snapshots; private chapter selections never enter the outbox. */
export const HOSTED_CHAPTER_EVENTS = {
  'com.rezics.content.manuscript.discovery.changed.v1': Type.Object(
    { catalogueId: uuid, decisionId: Type.Union([uuid, Type.Null()]) },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.discovery.projected.v1': Type.Object(
    { decisionId: uuid },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.order-editor.changed.v1': Type.Object(
    { catalogueId: uuid },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.chapters-reordered.v1': changed,
  'com.rezics.content.manuscript.title-editor.changed.v1': Type.Object(
    { catalogueId: uuid },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.title-edited.v1': changed,
  'com.rezics.content.manuscript.changed.v1': Type.Object(
    { catalogueId: uuid, documentId: uuid, revisionId: uuid },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.visibility.v1': Type.Object(
    {
      catalogueId: uuid,
      revisionId: uuid,
      previousPublishedRevisionId: Type.Union([uuid, Type.Null()]),
      visibility: Type.Union([Type.Literal('draft'), Type.Literal('published')]),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.hosted-catalogue-subject.projected.v1': Type.Object(
    {
      subjectId: uuid,
      catalogueId: uuid,
      sourceEpoch: Type.Integer({ minimum: 1 }),
      sourcePosition: Type.String({ pattern: '^[1-9][0-9]*$' }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.hosted-catalogue.create.v1': changed,
  'com.rezics.content.hosted-catalogue.revise.v1': changed,
  'com.rezics.content.hosted-catalogue.publish.v1': changed,
  'com.rezics.content.hosted-catalogue.preparation.changed.v1': preparationChanged,
  'com.rezics.content.hosted-catalogue.activation.changed.v1': preparationChanged,
  'com.rezics.content.hosted-catalogue.publication.activated.v1': preparationChanged,
} as const;
