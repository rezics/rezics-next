import { expect, expectTypeOf, test } from 'bun:test';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import { QueryShareSchema } from '../../src/search/http/query-share-schemas.ts';

test('the mounted query-share reason accepts only the declared vocabulary', () => {
  const reasons = ['ready', 'private_context', 'unsupported', 'oversized', 'unavailable'] as const;
  expectTypeOf<Static<typeof QueryShareSchema>['reason']>().toEqualTypeOf<(typeof reasons)[number]>();
  for (const reason of reasons) expect(Value.Check(QueryShareSchema.properties.reason, reason)).toBe(true);
  expect(Value.Check(QueryShareSchema.properties.reason, 'exception text')).toBe(false);
});
