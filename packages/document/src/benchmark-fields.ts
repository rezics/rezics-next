// SPDX-License-Identifier: Apache-2.0
import * as t from './schema-builders.ts';

export const closed = { additionalProperties: false };
export const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
export const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
export const score = t.Number({ minimum: -1e12, maximum: 1e12 });
export const cursor = t.String({ minLength: 1, maxLength: 4096, pattern: '^[A-Za-z0-9_-]+$' });
export const visibility = t.Union([t.Literal('public'), t.Literal('private')]);
export const filters = {
  subjectId: t.Optional(id),
  releaseId: t.Optional(id),
  id: t.Optional(id),
};
