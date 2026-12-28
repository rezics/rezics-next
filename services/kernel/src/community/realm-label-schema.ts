import { t } from 'elysia';

export const RealmLabelSchema = t.Object(
  {
    id: t.String({ format: 'uuid' }),
    title: t.String({ minLength: 1, maxLength: 1024 }),
    address: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
    summary: t.String({ maxLength: 160 }),
  },
  { additionalProperties: false },
);
