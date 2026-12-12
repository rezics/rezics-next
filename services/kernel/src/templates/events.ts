import { Type } from 'typebox';

const changed = Type.Object(
  { templateId: Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' }) },
  { additionalProperties: false },
);
export const TEMPLATE_EVENTS = {
  'com.rezics.template.changed.v1': changed,
  'com.rezics.template.participated.v1': changed,
} as const;
