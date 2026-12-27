import { t } from 'elysia';
import type { TSchema } from 'typebox';

export const object = <P extends Parameters<typeof t.Object>[0]>(properties: P) =>
  t.Object(properties, { additionalProperties: false });
export const strings = <const Values extends string[]>(...values: Values) => t.Enum(values);
export const nullable = <S extends TSchema>(schema: S) => t.Union([schema, t.Null()]);
export const uuid = t.String({ format: 'uuid' });
export const text = t.String();
export const nullableText = nullable(text);
export const count = t.Integer({ minimum: 0 });
export const limits = (values: Record<string, number>) =>
  object(Object.fromEntries(Object.entries(values).map(([key, value]) => [key, t.Literal(value)])));
export const progressMode = strings('scalar_amount', 'cursor_position', 'completed_units');

// Routes bind their native service result types. Keep the nested wire schema trees out of declaration emit.
export type ObjectResponse = TSchema & { type: 'object' };
export const responseSchemas = <Operation extends string>(schemas: Record<Operation, ObjectResponse>) => schemas;
