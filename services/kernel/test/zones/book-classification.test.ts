import { expect, test } from 'bun:test';
import { Value } from 'typebox/value';
import { typeListFilter } from '@rezics/composition';
import { admitFilter } from '@rezics/filter';
import { bundledRelease } from '@rezics/definitions/bundled';
import { newId } from '../../src/route/route.ts';
import { advanceBookClassifications } from '../../src/zones/book-classification.ts';
import { bookListScopeFilter, type ZoneMembership } from '../../src/zones/membership.ts';
import { ZonePagePositionSchema } from '../../src/zones/page-position.ts';
import { type ZonePagePosition } from '../../src/zones/page-work.ts';
import type { BookClassificationSupport } from '../../src/search/index.ts';

const node = 'works';
const scheme = newId(1);
const ids = Array.from({ length: 12 }, () => newId(2)).sort();
const group = (work: string, concept: string): BookClassificationSupport => ({
  work,
  concept,
  scheme,
  property: 'schema:keywords',
  slot: newId(2),
  candidate: newId(2),
  schemeSlot: newId(3),
  membership: newId(3),
});

function membership(eligible: Set<string>): ZoneMembership {
  const contains: ZoneMembership['contains'] = async (id) => ({ value: eligible.has(id), source: 0 });
  const stream = {
    basis: 'scope',
    member: contains,
    async prefix(after: readonly unknown[] | null, quota: number) {
      const available = ids.filter((id) => !after || id > String(after[0]));
      const rows = available.slice(0, quota).map((id) => ({ id, source: 0, key: [id] as const }));
      return { rows, covered: rows.at(-1)?.key ?? null, exhausted: available.length <= quota };
    },
  };
  return { basis: 'scope+mount', order: 'id', streams: [stream, stream], contains, prefixAvailable: () => true };
}

type Source = Parameters<typeof advanceBookClassifications>[2];
function sourceFor(rows: BookClassificationSupport[]): Source {
  return {
    windowSize: 4,
    generation: async () => 'generation',
    async page(keys) {
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.length).toBeLessThanOrEqual(4);
      return { supports: rows.filter((row) => keys.includes(row.work)), next: undefined };
    },
    async disclose(keys) {
      return keys
        .filter((row) => rows.some((current) => current.candidate === row.candidate))
        .map((support) => ({ support, label: 'Family' }));
    },
  };
}

async function readAll(scope: ZoneMembership, source: Source, afterStep?: () => void) {
  let position: ZonePagePosition = { reads: {} };
  for (let step = 0; step < 16; step++) {
    const before = JSON.stringify(position);
    const result = await advanceBookClassifications({ node, position }, scope, source, () => 256);
    if (result.status === 200) return result.entries;
    expect(result).toEqual({ status: 202 });
    const encoded = JSON.stringify(position);
    expect(encoded).not.toEqual(before);
    expect(encoded).not.toContain('Family');
    position = Value.Decode(ZonePagePositionSchema, JSON.parse(encoded)) as ZonePagePosition;
    afterStep?.();
  }
  throw new Error('Classification did not finish under stable input');
}

test('overlaps, sparse ineligible works and equal names keep exact property, scheme and Concept identities', async () => {
  const first = group(ids[0]!, newId(3));
  const second = { ...group(ids[11]!, first.concept), property: 'schema:genre' as const };
  const third = { ...group(ids[11]!, first.concept), scheme: newId(4) };
  const other = group(ids[5]!, newId(4));
  const rows = [first, group(ids[1]!, first.concept), second, third, other];
  const seen: string[] = [];
  const source = sourceFor(rows);
  const page = source.page;
  source.page = async (works, after) => {
    seen.push(...works);
    return page(works, after);
  };
  const keys = [ids[0]!, ids[1]!, ids[3]!, ids[4]!, ids[11]!];
  const entries = await readAll(membership(new Set(keys)), source);
  expect(seen).toEqual(keys);
  expect(entries).toEqual([
    ...[scheme, third.scheme].sort().map((value) => ({
      node,
      property: first.property,
      scheme: value,
      concept: first.concept,
      label: 'Family',
    })),
    { node, property: second.property, scheme, concept: second.concept, label: 'Family' },
  ]);
});

test('the smallest native values can arrive in the last work window and are never ranked by support', async () => {
  const terms = ids.map(() => newId(3)).sort();
  const rows = ids.map((id, index) => group(id, terms[terms.length - 1 - index]!));
  const entries = await readAll(membership(new Set(ids)), sourceFor(rows));
  expect(entries.map((entry) => entry.concept)).toEqual(terms.slice(0, 8));
});

test('a stale retained witness restarts the bounded scan and allows another surviving support', async () => {
  const retained = group(ids[3]!, newId(3));
  const survivor = group(ids[0]!, retained.concept);
  const withdrawn = group(ids[2]!, newId(3));
  const supports = [survivor, withdrawn, retained];
  const entries = await readAll(membership(new Set(ids)), sourceFor(supports), () => supports.splice(1));
  expect(entries).toEqual([{ node, property: survivor.property, concept: survivor.concept, scheme, label: 'Family' }]);
});

test('replay loses a group when its last work is no longer a member, even at an unchanged index generation', async () => {
  const eligible = new Set(ids);
  const support = group(ids[0]!, newId(3));
  expect(await readAll(membership(eligible), sourceFor([support]), () => eligible.delete(ids[0]!))).toEqual([]);
});

test('a sparse scheme window resumes inside its work before advancing the union', async () => {
  const support = group(ids[0]!, newId(3));
  const source = sourceFor([support]);
  const scope = membership(new Set([ids[0]!]));
  const after = {
    subject: support.concept,
    property: 'skos:inScheme',
    slot: support.schemeSlot,
    candidate: support.membership,
  };
  let calls = 0;
  source.page = async (works, cursor) => {
    expect(works).toEqual([support.work]);
    if (++calls === 1) return { supports: [], next: { scheme: after } };
    expect(cursor.scheme).toEqual(after);
    return { supports: [support], next: undefined };
  };
  expect(await readAll(scope, source)).toHaveLength(1);
  expect(calls).toBe(2);
});

test('configured Book scopes form one released union and the exact list predicate remains mandatory', () => {
  const concept = newId(3);
  const tag = { statement: { property: 'schema:keywords', in: [concept], concept: { scheme } } };
  const filter = typeListFilter(['schema:Book'], tag);
  const scopes = ['book/all', 'book/editions', 'book/before-2000'];
  const combined = bookListScopeFilter(scopes, filter)!;
  expect(combined).toEqual({
    and: [{ type: { in: ['schema:Book'] } }, tag, { or: scopes.map((saved) => ({ saved })) }],
  });
  expect(admitFilter(combined, bundledRelease)).toMatchObject({
    and: [
      { type: { in: ['schema:Book'] } },
      tag,
      { or: scopes.map((saved) => bundledRelease.filters![saved]!.filter) },
    ],
  });
  expect(bookListScopeFilter([], filter)).toBeNull();
  expect(bookListScopeFilter(scopes, { type: { in: ['bf:Instance'] } })).toBeNull();
});
