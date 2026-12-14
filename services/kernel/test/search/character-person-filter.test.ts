import { expect, test } from 'bun:test';
import { admitFilter, parseFilter, type FilterRelease } from '@rezics/filter';
import { compileCurrentFilter } from '../../src/search/current-filter-plan.ts';
import { holdsCurrentStatements } from '../../src/search/current-leaf.ts';
import { checkHits } from '../../src/search/disclosure/check.ts';
import { compileFilter } from '../../src/search/filter.ts';
import type { IndexedSubject, SubjectSource } from '../../src/search/source.ts';

const id = (n: number) => `018f0000-0000-7000-8000-00a0${String(n).padStart(8, '0')}`;
const property = 'wdt:P725';
const role = 'wdt:P3831';
const character = 'wdt:P453';
const release: FilterRelease = {
  types: { 'schema:Person': {}, 'schema:Movie': { facets: [property] } },
  properties: {
    [property]: { datatype: 'wikibase-item', relation: { group: 'credit' }, qualifiers: [role, character] },
    [role]: { datatype: 'wikibase-item' },
    [character]: { datatype: 'wikibase-item' },
  },
};
const selected = (portrayed: string) => ({
  statement: {
    property,
    inverse: true,
    in: [id(2)],
    qualifiers: [
      { property: role, in: [id(3)] },
      { property: character, in: [portrayed] },
    ],
  },
});
const actor: IndexedSubject = {
  id: id(1),
  type: 'schema:Person',
  visibility: 'visible',
  redirect: null,
  securityRevision: 1,
  labels: [],
  aliases: [],
  descriptions: [],
  statements: [],
};
const work: IndexedSubject = {
  id: id(2),
  type: 'schema:Movie',
  visibility: 'visible',
  redirect: null,
  securityRevision: 1,
  labels: [],
  aliases: [],
  descriptions: [],
  statements: [id(4), id(5)].map((portrayed) => ({
    property,
    value: actor.id,
    qualifiers: [
      { property: role, value: id(3) },
      { property: character, value: portrayed },
    ],
  })),
};
const hit = { id: actor.id, partition: 10, securityRevision: 1, matched: [] };
const workHit = { id: work.id, partition: 10, securityRevision: 1, matched: [] };
const type = { type: { in: [actor.type] } };

function fixture() {
  let position = 1n;
  let head = 1;
  let current = actor;
  let available = true;
  const calls: string[] = [];
  const source: SubjectSource = {
    read: async (partition, ids) => ({
      partition,
      position,
      subjects: ids.flatMap((subject) => (subject === current.id ? [current] : subject === work.id ? [work] : [])),
    }),
    count: async () => ({ position, count: 1 }),
    matchRelationFacets: async (_, probes) => {
      const statements = [id(4), id(5)].map((portrayed) => ({
        property,
        value: actor.id,
        qualifiers: [
          { property: role, value: id(3) },
          { property: character, value: portrayed },
        ],
      }));
      return probes.map((probe) => {
        calls.push(probe.subject);
        return (
          available &&
          probe.subject === id(2) &&
          holdsCurrentStatements(statements, {
            facet: 'statement',
            property: probe.property,
            values: [probe.value],
            ...(probe.qualifiers ? { qualifiers: probe.qualifiers } : {}),
          })
        );
      });
    },
  };
  return {
    source,
    calls,
    observeRelationRelease: async () => ({ digest: 'release', head, release }),
    hideWork: () => {
      available = false;
    },
    mutate: () => {
      position++;
      current = { ...current, securityRevision: 2 };
    },
    replaceRelease: () => {
      head++;
    },
  };
}
async function lookup(f: ReturnType<typeof fixture>, input: unknown, hits = [hit]) {
  const filter = admitFilter(parseFilter(input), release, { inverse: true });
  const compiled = compileFilter(filter, { prefix: 'f', relationOverflow: true });
  return checkHits(f.source, hits, new Map(compiled.leaves.map((leaf) => [leaf.name, leaf])), {
    filter,
    relationProperties: [property],
    observeRelationRelease: f.observeRelationRelease,
  });
}

test('inverse filters retain both polarities and repeated credits through the current Boolean matcher', async () => {
  const f = fixture();
  expect((await lookup(f, { and: [type, selected(id(4)), selected(id(5))] })).passed).toHaveLength(1);
  expect(f.calls).toEqual([id(2), id(2)]);
  const filter = parseFilter({ and: [type, { not: selected(id(6)) }] });
  const compiled = compileFilter(filter, { prefix: 'f' });
  expect(compiled.query).toEqual({
    bool: { filter: [{ terms: { type: [actor.type], _name: 'f0' } }, { match_all: { _name: 'f1' } }] },
  });
  expect((await lookup(f, filter)).passed).toEqual([]);
  f.hideWork();
  expect((await lookup(f, { and: [type, { not: selected(id(4)) }] })).passed).toEqual([]);
  expect((await lookup(f, { or: [type, { not: selected(id(4)) }] })).passed).toHaveLength(1);
  const forward = { statement: { property, in: [id(2)], qualifiers: selected(id(4)).statement.qualifiers } };
  expect(compileCurrentFilter({ and: [parseFilter(selected(id(4))), parseFilter(forward)] }).leaves).toHaveLength(2);
});

test('candidate and release changes retire the complete inverse disclosure window', async () => {
  for (const mutation of ['mutate', 'replaceRelease'] as const) {
    const f = fixture();
    const match = f.source.matchRelationFacets!;
    f.source.matchRelationFacets = async (partition, probes) => {
      const results = await match(partition, probes);
      f[mutation]();
      return results;
    };
    const result = await lookup(f, { and: [type, selected(id(4))] });
    expect(result.passed).toEqual([]);
    expect(result.relationRejected).toBe(true);
  }
});

test('direct and inverse traversal return opposite current populations with the same statement qualifier', async () => {
  const f = fixture();
  const qualifiers = selected(id(4)).statement.qualifiers;
  const types = { type: { in: ['schema:Person', 'schema:Movie'] } };
  const direct = {
    and: [types, { statement: { property, in: [actor.id], qualifiers } }],
  };
  const inverse = { and: [types, selected(id(4))] };

  const directResults = await lookup(f, direct, [hit, workHit]);
  const inverseResults = await lookup(f, inverse, [hit, workHit]);
  expect(directResults.passed.map(({ subject }) => subject.id)).toEqual([work.id]);
  expect(inverseResults.passed.map(({ subject }) => subject.id)).toEqual([actor.id]);
});

// A mixed search can reach the same native credit in both directions. Only
// an affirmative forward witness proves the inverse, even under NOT.
function retainedCredits(change?: 'epoch' | 'visibility' | 'position' | 'release' | 'receipt' | 'partial') {
  const other = { ...actor, id: actor.id.replace('00a0', '00b0') };
  const people = [actor, work, other];
  const hits = [hit, workHit, { ...hit, id: other.id, partition: 11 }];
  const calls = { reads: 0, anchors: 0, releases: 0, prepared: 0, matches: 0, closes: 0, sharedCredit: 0 };
  const source: SubjectSource = {
    async read(partition, ids) {
      calls.reads++;
      return { position: 7n, epoch: 1, partition, subjects: people.filter(({ id }) => ids.includes(id)) };
    },
    async readAnchors(ids) {
      calls.anchors++;
      expect(new Set(ids)).toEqual(new Set(people.map(({ id }) => id)));
      return new Map(
        [10, 11].map((partition) => [
          partition,
          {
            partition,
            epoch: change === 'epoch' && partition === 11 ? 2 : 1,
            position: change === 'position' && partition === 11 ? 8n : 7n,
            subjects:
              partition === 10
                ? [actor, work]
                : [{ ...other, visibility: change === 'visibility' ? ('hidden' as const) : ('visible' as const) }],
          },
        ]),
      );
    },
    count: async () => ({ position: 7n, count: 3 }),
    async prepareRelationFacets(probes) {
      calls.prepared++;
      return {
        bounds: [],
        async match() {
          calls.matches++;
          const values = probes.map((probe) => {
            if (probe.subject !== work.id || probe.value !== actor.id) return false;
            const matches = holdsCurrentStatements(work.statements, {
              facet: 'statement',
              property,
              values: [probe.value],
              ...(probe.qualifiers ? { qualifiers: probe.qualifiers } : {}),
            });
            if (matches === true) calls.sharedCredit++;
            return matches;
          });
          return change === 'partial' ? values.slice(1) : values;
        },
        async revalidate() {
          calls.closes++;
          return change !== 'receipt';
        },
      };
    },
  };
  const forward = { statement: { property, in: [actor.id], qualifiers: selected(id(4)).statement.qualifiers } };
  const mixed = {
    or: [
      { and: [type, { or: [selected(id(4)), selected(id(6))] }] },
      { and: [{ type: { in: [work.type] } }, forward] },
    ],
  };
  const lookup = (input: unknown = mixed) =>
    checkHits(source, hits, new Map(), {
      filter: admitFilter(parseFilter(input), release, { inverse: true }),
      relationProperties: [property],
      includeOutcomes: true,
      async observeRelationRelease() {
        calls.releases++;
        return { digest: 'release', head: change === 'release' ? calls.releases : 1, release };
      },
    });
  return { calls, lookup };
}

test('a qualified forward and inverse search shares a single page proof across candidate homes', async () => {
  const f = retainedCredits();
  const result = await f.lookup();
  expect(result.passed.map(({ subject }) => subject.id)).toEqual([actor.id, work.id]);
  expect(result.outcomes).toEqual([true, true, 'not_proven']);
  expect(f.calls).toEqual({ reads: 2, anchors: 1, releases: 2, prepared: 1, matches: 1, closes: 1, sharedCredit: 1 });
  const excluded = await retainedCredits().lookup({ and: [type, { not: selected(id(6)) }] });
  expect(excluded.passed).toEqual([]);
  expect(excluded.outcomes).toEqual(['not_proven', false, 'not_proven']);
});

test('retained inverse evidence cannot cross a changed home, release or incomplete witness set', async () => {
  for (const change of ['epoch', 'visibility', 'position', 'release', 'receipt'] as const) {
    const result = await retainedCredits(change).lookup();
    expect(result.passed, change).toEqual([]);
    expect(result.relationRejected, change).toBe(true);
    expect(result.outcomes, change).toEqual(Array(3).fill('not_proven'));
  }
  await expect(retainedCredits('partial').lookup()).rejects.toThrow('Malformed relation facet probe results');
});
