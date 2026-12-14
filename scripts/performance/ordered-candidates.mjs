// Offline comparison. Only the iterator, allowance and consumed-prefix logic come from Kernel.
import { strict as assert } from 'node:assert';
import { collectRetainedUsefulPage } from '../../services/kernel/src/search/useful-page.ts';

const limit = 20;
const length = 1000;

// Exactly 100 current winners. Twenty of those have incomplete evidence on the index.
// Every winner requires both the positive fact and the rest of the current predicate.
// Move only the uncertain non-winners. Keep each real winner at the same raw position.
function population(uncertainRejects, clustered, maintenance) {
  const rows = [];
  let rejects = 0;
  for (let i = 0; i < length; i++) {
    const eligible = i % 10 === 0;
    // In the repair experiment twenty true tag matches fail a second condition.
    const tag = eligible || (maintenance && i % 50 === 1);
    const misses = maintenance ? 880 : 900;
    const k = rejects;
    if (!tag) rejects++;
    const incomplete = tag
      ? i % 50 === 0
      : clustered
        ? k < uncertainRejects
        : Math.floor(((k + 1) * uncertainRejects) / misses) > Math.floor((k * uncertainRejects) / misses);
    rows.push({ eligible, tag, incomplete, posted: tag && !incomplete });
  }
  return rows;
}

async function open(rows, prepared) {
  let start = 0;
  let previous;
  const page = await collectRetainedUsefulPage({
    limit,
    prepared,
    freshIdPage: !prepared,
    async read(size, refill) {
      if (previous) {
        assert.equal(refill.execution, previous.execution);
        assert.equal(refill.consumed, previous.hits.length);
        start += refill.consumed;
      } else assert.equal(refill, undefined);
      const hits = rows.slice(start, start + size);
      previous = {
        execution: String(start),
        hits,
        window: {
          examined: hits.length,
          positions: hits.map((_, i) => i),
          exhausted: start + hits.length === rows.length,
        },
      };
      return previous;
    },
    async check(hits) {
      return new Map(hits.filter((row) => row.eligible).map((row) => [row, row.id]));
    },
    canonicalId: (id) => id,
  });
  assert.equal(page.continuation.execution, previous.execution);
  return { ...page, consumed: start + page.continuation.consumed };
}

// The repair scheduler sees only which IDs lack complete evidence.
function schedule(incomplete, budget, policy, width) {
  if (!budget) return [];
  assert.ok(budget <= incomplete.length);
  if (policy === 'spread')
    return Array.from({ length: budget }, (_, i) => incomplete[Math.floor(((i + 0.5) * incomplete.length) / budget)]);
  assert.equal(policy, 'density');
  const groups = Array.from({ length: length / width }, () => []);
  for (const id of incomplete) groups[Math.floor(id / width)].push(id);
  const jobs = [];
  while (jobs.length < budget) {
    const group = groups.reduce((left, right) => (left.length >= right.length ? left : right));
    jobs.push(group.pop());
  }
  return jobs;
}

async function compare(uncertainRejects, clustered, prepared, budget = 0, policy = 'none', width = null) {
  const maintenance = policy !== 'none';
  const populationRows = population(uncertainRejects, clustered, maintenance);
  let filled = 0;
  let examined = 0;
  let unsafe = 0;
  let pruned = 0;
  for (let offset = 0; offset < length; offset++) {
    // Rotate the evidence across unique ascending IDs, never the order within an execution.
    const ordered = Array.from({ length }, (_, id) => ({
      ...populationRows[(id + offset) % length],
      sort: [id],
      id: String(id).padStart(4, '0'),
    }));
    const expected = ordered.filter((row) => row.eligible).map((row) => row.id);
    assert.equal(expected.length, 100);
    const incomplete = ordered.flatMap((row, i) => (row.incomplete ? [i] : []));
    assert.equal(incomplete.length, uncertainRejects + 20);
    const selected = schedule(incomplete, budget, policy, width);
    assert.equal(new Set(selected).size, budget);
    for (const id of selected) {
      const row = ordered[id];
      // Simulated same-cut source. An unknown winner becomes an exact positive.
      assert.ok(row.incomplete);
      row.posted = row.tag;
      row.incomplete = false;
      if (!row.posted) pruned++;
    }
    const candidates = ordered.filter((row) => row.posted || row.incomplete);
    assert.equal(candidates.filter((row) => row.eligible).length, expected.length);
    const page = await open(candidates, prepared);
    examined += page.candidates;
    // A partial page must prepare. The first useful successor must remain unconsumed.
    assert.deepEqual(page.values, expected.slice(0, page.values.length));
    assert.equal(candidates.slice(page.consumed).find((row) => row.eligible)?.id, expected[page.values.length]);
    if (page.status === 'filled') {
      assert.equal(page.values.length, limit);
      filled++;
    } else assert.equal(page.status, 'preparing');
    const exactOnly = ordered.filter((row) => row.posted && row.eligible).slice(0, limit);
    if (exactOnly.length !== limit || exactOnly.some((row, i) => row.id !== expected[i])) unsafe++;
  }
  return {
    prepared, uncertainRejects, clustered, budget, policy, width, pruned,
    filled, offered: length, examined, wrongExactOnly: unsafe,
  };
}

for (const prepared of [false, true])
  for (const unknown of [900, 140, 60])
    for (const clustered of unknown === 900 ? [false] : [false, true])
      console.log(JSON.stringify(await compare(unknown, clustered, prepared)));

for (const prepared of [false, true])
  for (const clustered of [false, true])
    for (const budget of [0, 40, 80, 120, 160]) {
      console.log(JSON.stringify(await compare(140, clustered, prepared, budget, budget ? 'spread' : 'untreated')));
      if (budget)
        for (const width of [25, 50, 100])
          console.log(JSON.stringify(await compare(140, clustered, prepared, budget, 'density', width)));
    }
