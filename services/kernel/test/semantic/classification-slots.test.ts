import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput, checkSubjectStructure } from '@rezics/definitions/validate';
import {
  isRelationProperty,
  itemFacts,
  relationSlotForApi,
  relationSlotForStatement,
  statementSlotId,
  SubjectInputError,
} from '../../src/semantic/core/item-projection.ts';
import { derivedId, routeOf } from '../../src/route/route.ts';

const route = { routeOf, derivedId } as Parameters<typeof relationSlotForApi>[0];
const subject = '00000000-0000-8000-8000-000000000001';
const targets = Array.from({ length: 198 }, (_, i) => `00000000-0000-8000-8000-${String(i + 2).padStart(12, '0')}`);

test('Work tags and occupations share a candidate slot only with the same Concept target', () => {
  for (const property of ['schema:genre', 'schema:keywords', 'wdt:P106']) {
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
});

test('creation limits selections by native slot, even for multivalued classifications', () => {
  const input = (type: string, property: string, count: number) => ({
    type,
    labels: { en: 'Classification' },
    statements: {
      [property]: targets
        .slice(0, count)
        .map((content) => ({ property: { id: property }, value: { type: 'value', content } })),
    },
  });
  const book = input('schema:Book', 'schema:genre', 33);
  expect(checkSubjectStructure(book).violations).toEqual([]);
  expect(checkSubjectInput(book, bundledRelease).violations).toEqual([]);
  const genres = itemFacts(route, subject, book, book.type, bundledRelease).filter((fact) => fact.kind === 'statement');
  expect(new Set(genres.map((fact) => fact.slot_id)).size).toBe(33);
  expect(() => itemFacts(route, subject, book)).toThrow(SubjectInputError);

  for (const [type, property] of [
    ['wd:Q20631656', 'schema:gamePlatform'],
    ['skos:Concept', 'skos:inScheme'],
  ] as const) {
    expect(isRelationProperty(bundledRelease, property)).toBe(false);
    const valid = input(type, property, 32);
    const facts = itemFacts(route, subject, valid, type, bundledRelease).filter((fact) => fact.kind === 'statement');
    expect(new Set(facts.map((fact) => fact.slot_id))).toEqual(new Set([statementSlotId(route, subject, property)]));
    expect(facts.at(-1)?.log_seq).toBe(32);
    const overfull = input(type, property, 33);
    expect(checkSubjectInput(overfull, bundledRelease).violations).toEqual([
      { pointer: `/statements/${property}`, code: 'out_of_range' },
    ]);
    expect(() => itemFacts(route, subject, overfull, type, bundledRelease)).toThrow(SubjectInputError);
  }
});
