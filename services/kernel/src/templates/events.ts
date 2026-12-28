import { Type } from 'typebox';

export const TEMPLATE_CHANGED = 'com.rezics.template.changed.v1';
export const TEMPLATE_PARTICIPATED = 'com.rezics.template.participated.v1';

const changed = Type.Object(
  { templateId: Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' }) },
  { additionalProperties: false },
);
export const TEMPLATE_EVENTS = {
  [TEMPLATE_CHANGED]: changed,
  [TEMPLATE_PARTICIPATED]: changed,
} as const;
