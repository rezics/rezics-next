// Run with Bun from the repository root. The real collector sees ordered,
// unique raw identities. A false bit consumes work but produces no visible hit.
import assert from 'node:assert/strict';
import { collectRetainedUsefulPage } from '../../services/kernel/src/search/useful-page.ts';

async function replay(limit, mode, bits) {
  let cursor = 0;
  let rounds = 0;
  const prepared = mode === 'prepared';
  const result = await collectRetainedUsefulPage({
    limit,
    prepared,
    freshIdPage: mode === 'sparse',
    canonicalId: (id) => id,
    async read(size, refill) {
      assert.ok(size <= Math.min(200, 2 * limit + 1));
      if (rounds) assert.equal(refill.size, size);
      const examined = Math.min(rounds ? 200 : 101, size);
      const hits = [];
      const positions = [];
      for (let n = 0; n < examined; n++, cursor++) {
        assert.ok(cursor < bits.length);
        if (!bits[cursor]) continue;
        hits.push({ id: String(cursor), sort: [cursor] });
        positions.push(n);
      }
      return { execution: String(++rounds), hits, window: { examined, positions, exhausted: false } };
    },
    check: async (hits) => new Map(hits.map((hit) => [hit, hit.id])),
  });
  assert.equal(cursor, result.candidates);
  assert.ok(cursor <= (prepared ? limit * 2 + 2 : Math.min(600, limit * 6 + 3)));
  assert.ok(rounds <= (prepared ? 2 : 3));
  const expected = [];
  for (let i = 0; i < cursor && expected.length < limit; i++) if (bits[i]) expected.push(String(i));
  assert.deepEqual(result.values, expected);
  assert.equal(result.status, expected.length === limit ? 'filled' : 'preparing');
  return result;
}

for (const mode of ['prior', 'sparse', 'prepared']) {
  const width = mode === 'prepared' ? 6 : 15;
  const trials = 2 ** width;
  let filled = 0;
  let work = 0;
  for (let mask = 0; mask < trials; mask++) {
    const result = await replay(
      2,
      mode,
      Array.from({ length: width }, (_, i) => Boolean(mask & (1 << i))),
    );
    filled += Number(result.status === 'filled');
    work += result.candidates;
  }
  console.log({ mode, trials, fill: filled / trials, examined: work / trials });
}

// Pair policies on the same long stream. These are hypothetical yields.
let state = 1401226;
function random() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
}
for (const p of [0.1, 0.2, 0.3, 0.5]) {
  const trials = 10_000;
  let before = 0,
    after = 0,
    priorWork = 0,
    work = 0;
  for (let i = 0; i < trials; i++) {
    const bits = Array.from({ length: 123 }, () => random() < p);
    const prior = await replay(20, 'prior', bits);
    const sparse = await replay(20, 'sparse', bits);
    before += Number(prior.status === 'filled');
    after += Number(sparse.status === 'filled');
    if (prior.status === 'filled') assert.deepEqual(sparse.values, prior.values);
    priorWork += prior.candidates;
    work += sparse.candidates;
  }
  console.log({ p, trials, before, after, priorExamined: priorWork / trials, examined: work / trials });
}
