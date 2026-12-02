import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import {
  isRelationProperty,
  relationSlotForApi,
  relationSlotForStatement,
  statementSlotId,
} from '../../src/semantic/core/item-projection.ts';
import { derivedId, routeOf } from '../../src/route/route.ts';

test('released Work tags share a candidate slot only with the same Concept target', () => {
  const route = { routeOf, derivedId } as Parameters<typeof relationSlotForApi>[0];
  const subject = '00000000-0000-8000-8000-000000000001';
  const targets = Array.from({ length: 198 }, (_, i) => `00000000-0000-8000-8000-${String(i + 2).padStart(12, '0')}`);
  for (const property of ['schema:genre', 'schema:keywords']) {
    expect(isRelationProperty(bundledRelease, property)).toBe(true);
    const relation = bundledRelease.properties[property]!.relation;
    const slots = targets.map((target) => {
      const slot = relationSlotForApi(route, subject, property, relation, { target });
      expect(
        relationSlotForStatement(
          route,
          subject,
          property,
          {
            value: { type: 'value', content: target },
            references: [{ parts: [] }],
          },
          relation,
        ),
      ).toBe(slot);
      return slot;
    });
    expect(new Set(slots).size).toBe(targets.length);
    expect(relationSlotForApi(route, subject, property, relation, {})).toBe(statementSlotId(route, subject, property));
  }
  expect(isRelationProperty(bundledRelease, 'schema:gamePlatform')).toBe(false);
});
