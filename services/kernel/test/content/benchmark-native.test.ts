import { benchmarkPriceFrontier, benchmarkPrompt } from '@rezics/document/benchmark-tasks';
import { expect, test } from 'bun:test';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeGrantor } from './support/native-system.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';
import { evaluate, judgmentScore, type Info } from '../../src/content/benchmarks/model.ts';
import { rankingTable } from '../../src/content/benchmarks/rankings.ts';

test('delayed reader evidence affects scoring but cannot enter the prediction request', () => {
  const info: Info = {
    title: 'Private title',
    subjectId: crypto.randomUUID(),
    version: '1',
    visibility: 'public',
    category: 'Fiction',
    mode: 'judgment',
    outputType: 'text',
  };
  const work = { workId: crypto.randomUUID(), revision: 'Known author', input: 'Only this text' };
  const answer = {
    releaseId: crypto.randomUUID(),
    provider: 'Example',
    origin: 'declared' as const,
    output: '[0,0,0,0.2,0.8]',
  };
  const predicted = evaluate(info, work, answer).prediction!;
  expect(judgmentScore(predicted, [0, 0, 0, 0, 4])).toBeUndefined();
  expect(judgmentScore(predicted, [0, 0, 0, 1, 4])).toBe(1);
  expect(judgmentScore([0, 0, 0, 0, 1], [5, 0, 0, 0, 0])).toBe(0);
  expect(benchmarkPrompt(info, work)).toEndWith('\n\nOnly this text');
  for (const secret of [info.title, work.workId, work.revision, answer.output])
    expect(benchmarkPrompt(info, work)).not.toContain(secret);
  for (const output of ['null', '[0,0,0,0,0]', '[0,0,0,-1,2]', '[0.5,0.5]'])
    expect(() => evaluate(info, work, { ...answer, output })).toThrow();
  const ranks = rankingTable(false);
  ranks.add(answer, 0, 1);
  ranks.add(answer, 0, 1);
  ranks.add(answer, 1, 0);
  ranks.add({ ...answer, origin: 'platform' }, 0, 0);
  expect(ranks.results()).toMatchObject([
    { origin: 'declared', score: 0.5, samples: 3, tasks: 2 },
    { origin: 'platform', score: 0, samples: 1, tasks: 1 },
  ]);
});

test('price comparisons preserve provider ties, separate sources and reject partial costs', () => {
  const board = rankingTable(true);
  const model = { releaseId: crypto.randomUUID(), origin: 'declared' as const };
  board.add({ ...model, provider: 'Incomplete', costUsd: 0 }, 0, 0);
  board.add({ ...model, provider: 'Incomplete' }, 0, 0);
  board.add({ ...model, provider: 'Cheap', costUsd: 1 }, 0, 3);
  board.add({ ...model, provider: 'Tie', costUsd: 1 }, 0, 3);
  board.add({ ...model, provider: 'Worse', costUsd: 1 }, 0, 4);
  board.add({ ...model, provider: 'Better', costUsd: 2 }, 0, 2);
  board.add({ ...model, provider: 'Verified', costUsd: 3, origin: 'platform' }, 0, 5);
  const best = benchmarkPriceFrontier({ taskCount: 1, lowerIsBetter: true }, board.results());
  expect(best.map((row) => row.provider)).toEqual(['Cheap', 'Tie', 'Better', 'Verified']);
  expect(benchmarkPriceFrontier({ taskCount: 2 }, board.results())).toEqual([]);
});

test('a blind voter sees no model metadata before choosing, and cannot revise the vote after reveal', async () => {
  const f = await postPublicationFixture();
  try {
    async function subject(type: string) {
      const { subject } = await f.command('/v1/subjects', { type, labels: { en: crypto.randomUUID() } });
      return subject.id as string;
    }
    const subjectId = await subject('rezics:Benchmark');
    const left = { releaseId: await subject('rezics:AIModelRelease'), provider: 'First', output: 'A poem' };
    const right = { releaseId: await subject('rezics:AIModelRelease'), provider: 'Second', output: 'Another poem' };
    const author = '/v1/accounts/' + f.author.actor.accountId + '/benchmarks';
    const voter = '/v1/accounts/' + f.system.actors.other.actor.accountId + '/benchmarks';
    const publication = {
      kind: 'publish',
      title: 'Poetry',
      version: '1',
      category: 'writing',
      mode: 'arena',
      visibility: 'public',
      subjectId,
      outputType: 'text',
      tasks: [{ input: 'Write a poem' }],
      permissionConfirmed: true,
    };
    const { id } = await f.command(author, publication, 200);
    await f.command(author, { kind: 'pair', id, task: 0, left, right }, 200);
    const path = '/v1/benchmarks?id=' + id;
    const read = () => f.call('GET', path, undefined, { other: true });
    const before = (await read()).value.detail;
    expect(before.rankings).toEqual([]);
    for (const secret of [left.releaseId, right.releaseId, left.provider, right.provider])
      expect(JSON.stringify(before)).not.toContain(secret);
    const [pair] = before.battles;
    const vote = { kind: 'vote', id, battleId: pair.id, choice: 'left' };
    expect((await f.call('POST', author, vote)).status).toBe(404);
    const key = crypto.randomUUID();
    expect((await f.call('POST', voter, vote, { other: true, key })).status).toBe(200);
    expect((await f.call('POST', voter, vote, { other: true, key })).status).toBe(200);
    expect((await f.call('POST', voter, { ...vote, choice: 'right' }, { other: true })).status).toBe(412);
    const after = (await read()).value.detail;
    expect(after.battles[0].reveal).toMatchObject({
      choice: 'left',
      left: { output: pair.left },
      votes: { left: 1, right: 0 },
    });
    expect(after.rankings[0].releaseId).toBe(after.battles[0].reveal.left.releaseId);
    const publicRead = async () => (await f.call('GET', path, undefined, { anonymous: true })).value.detail;
    expect((await publicRead()).rankings).toEqual([]);
    for (let i = 1; i < 5; i++) {
      await f.command(author, { kind: 'pair', id, task: 0, left, right }, 200);
      const next = (await read()).value.detail.battles[0];
      expect((await publicRead()).rankings).toEqual([]);
      await f.call('POST', voter, { ...vote, battleId: next.id }, { other: true });
    }
    const aggregate = await publicRead();
    expect(aggregate.rankings).toMatchObject([{ samples: 5 }, { samples: 5 }]);
    for (const entry of aggregate.battles) expect(entry.reveal).toBeUndefined();
    await f.command(author, { kind: 'withdraw', id }, 200);
    expect((await read()).status).toBe(404);
    const trash = '/v1/accounts/' + f.author.actor.accountId + '/trash';
    const item = (await f.call('GET', trash)).value.items.find((r: { kind: string }) => r.kind === 'benchmark_version');
    expect((await f.call('POST', trash + '/' + item.ticket + '/restore')).status).toBe(200);
    expect((await publicRead()).rankings).toEqual(aggregate.rankings);
    const privateVersion = await f.command(
      author,
      {
        ...publication,
        version: '2',
        visibility: 'private',
        mode: 'exact',
        tasks: [{ input: 'A', expected: 'Secret answer' }],
      },
      200,
    );
    const privatePath = '/v1/benchmarks?id=' + privateVersion.id;
    expect((await f.call('GET', privatePath, undefined, { other: true })).status).toBe(404);
    expect(JSON.stringify((await f.call('GET', privatePath)).value)).not.toContain('Secret answer');
  } finally {
    await f.close();
  }
}, 180000);

test('a report compares only disclosed, independent observations without creating a version or a run', async () => {
  const f = await postPublicationFixture();
  try {
    const subject = async (type: string) =>
      (await f.command('/v1/subjects', { type, labels: { en: crypto.randomUUID() } })).subject.id as string;
    const subjectId = await subject('rezics:Benchmark');
    const releaseId = await subject('rezics:AIModelRelease');
    const secondRelease = await subject('rezics:AIModelRelease');
    const owner = '/v1/accounts/' + f.author.actor.accountId + '/benchmarks';
    const other = '/v1/accounts/' + f.system.actors.other.actor.accountId + '/benchmarks';
    const report = {
      kind: 'report',
      subjectId,
      visibility: 'public',
      method: 'Test set 2',
      metric: 'Error',
      unit: '%',
      lowerIsBetter: true,
      conditions: 'Zero shot',
      source: 'https://example.org/study#page=2',
      results: [{ releaseId, score: 0, samples: 42 }],
    };
    const key = crypto.randomUUID();
    const saved = await f.call('POST', owner, report, { key });
    expect(saved.status).toBe(200);
    expect((await f.call('POST', owner, report, { key })).value).toEqual(saved.value);
    const first = saved.value.id;
    const route = '/v1/benchmarks?view=reports';
    const detail = route + '&id=' + first;
    const publicRead = (path: string) => f.call('GET', path, undefined, { anonymous: true });
    const compare = (id: string) => publicRead(detail + '&against=' + id);
    const byRelease = () => publicRead(route + '&releaseId=' + releaseId);
    expect((await byRelease()).value.reports).toMatchObject([
      { id: first, origin: 'external', owned: false, results: report.results },
    ]);
    expect((await publicRead('/v1/benchmarks?subjectId=' + subjectId)).value.items).toEqual([]);
    expect((await publicRead(route + '&releaseId=' + secondRelease)).value.reports).toEqual([]);
    await f.command(owner, { ...report, results: [...report.results, ...report.results] }, 400);
    await f.command(owner, { ...report, results: [{ releaseId: subjectId, score: 1 }] }, 404);
    await f.command(owner, { ...report, source: 'http://example.org' }, 400);
    await f.command(owner, { ...report, source: 'https://example.org/broken link' }, 400);
    await f.command(owner, { ...report, origin: 'platform' }, 400);
    const { id: privateId } = await f.command(owner, { ...report, visibility: 'private', source: undefined }, 200);
    expect((await compare(privateId)).status).toBe(404);
    expect((await f.call('GET', route + '&id=' + privateId)).value.reports).toMatchObject([
      { owned: true, origin: 'declared' },
    ]);
    expect((await byRelease()).value.reports).toHaveLength(1);
    const { id: repeat } = await f.command(owner, { ...report, source: 'https://example.org/study#table2' }, 200);
    expect((await compare(repeat)).value.comparison.rows).toEqual([
      { releaseId, first: 0, second: 0, repeated: 'duplicate' },
    ]);
    const { id: correction } = await f.command(owner, { ...report, results: [{ releaseId, score: 2 }] }, 200);
    expect((await compare(correction)).value.comparison.rows).toEqual([
      { releaseId, first: 0, second: 2, repeated: 'conflict' },
    ]);
    const { id: otherScale } = await f.command(
      owner,
      {
        ...report,
        source: undefined,
        citation: 'Results, table 3',
        unit: 'ratio',
        conditions: undefined,
      },
      200,
    );
    const incompatible = (await compare(otherScale)).value.comparison;
    expect(incompatible.mismatches).toEqual(['unit', 'conditions']);
    expect(incompatible.rows[0].delta).toBeUndefined();
    const external = { ...report, source: 'https://example.org/replication' };
    const { id: pair } = await f.command(
      owner,
      {
        ...external,
        results: [
          { releaseId, score: 2 },
          { releaseId: secondRelease, score: 3 },
        ],
      },
      200,
    );
    expect((await compare(pair)).value.comparison.rows).toEqual([
      { releaseId, first: 0, second: 2, delta: 2 },
      { releaseId: secondRelease, first: null, second: 3 },
    ]);
    const { id: another } = await f.command(
      owner,
      {
        ...external,
        results: [{ releaseId: secondRelease, score: 3 }],
      },
      200,
    );
    expect((await compare(another)).value.comparison.betweenReleases).toBe(3);
    const withdrawal = { kind: 'withdrawReport', id: another };
    expect((await f.call('POST', other, withdrawal, { other: true })).status).toBe(404);
    expect((await compare(another)).status).toBe(200);
    const withdrawKey = crypto.randomUUID();
    for (let i = 0; i < 2; i++)
      expect((await f.call('POST', owner, withdrawal, { key: withdrawKey })).status).toBe(200);
    expect((await compare(another)).status).toBe(404);
    await grantAccountActions(
      f.system.kernel,
      nativeGrantor(f.system),
      { route: 0, id: GLOBAL_CONTEXT },
      f.author.actor.accountId,
      ['moderation:hide'],
    );
    await f.command('/v1/subjects/' + secondRelease + ':hide', { reason: 'Withhold release' }, 200);
    expect((await compare(pair)).status).toBe(404);
    expect((await publicRead(detail)).status).toBe(200);
    expect(JSON.stringify((await byRelease()).value)).not.toContain(pair);
    const receipts = route + '&mine=1';
    expect((await publicRead(receipts)).status).toBe(403);
    expect((await f.call('GET', receipts, undefined, { other: true })).value.receipts).toEqual([]);
    const mine = (await f.call('GET', receipts)).value;
    expect(mine.reports).toEqual([]);
    expect(mine.receipts).toContainEqual({ id: pair, available: false, createdAt: expect.any(String) });
    expect(JSON.stringify(mine)).not.toContain(secondRelease);
    await f.command(owner, { kind: 'withdrawReport', id: pair }, 200);
    expect(JSON.stringify((await f.call('GET', receipts)).value)).not.toContain(pair);
  } finally {
    await f.close();
  }
}, 180000);

test('a fully withheld benchmark window continues without exposing its last candidate or accepting a different list', async () => {
  const f = await postPublicationFixture();
  try {
    const subject = async (type: string) =>
      (await f.command('/v1/subjects', { type, labels: { en: crypto.randomUUID() } })).subject.id as string;
    const subjectId = await subject('rezics:Benchmark');
    const visible = await subject('rezics:AIModelRelease');
    const hidden = await subject('rezics:AIModelRelease');
    const owner = '/v1/accounts/' + f.author.actor.accountId + '/benchmarks';
    const report = (releaseId: string) =>
      f.command(
        owner,
        {
          kind: 'report',
          visibility: 'public',
          subjectId,
          method: 'Validation',
          metric: 'Accuracy',
          unit: '%',
          results: [{ releaseId, score: 72 }],
        },
        200,
      );
    const publication = {
      kind: 'publish',
      visibility: 'public',
      subjectId,
      title: 'Station names',
      category: 'Places',
      outputType: 'text',
      permissionConfirmed: true,
    };
    const oldest = await report(visible);
    const version = await f.command(
      owner,
      {
        ...publication,
        mode: 'exact',
        version: '1',
        tasks: [{ input: 'First stop?', expected: 'Birch' }],
      },
      200,
    );
    const answer = (releaseId: string) =>
      f.command(
        owner,
        {
          kind: 'submit',
          id: version.id,
          task: 0,
          answer: { releaseId, output: 'Birch', provider: 'Transit Lab' },
        },
        200,
      );
    await answer(visible);
    for (let index = 0; index < 16; index++) {
      await answer(hidden);
      if (index < 12) {
        await report(hidden);
        await f.command(
          owner,
          {
            ...publication,
            mode: 'rubric',
            version: String(index + 2),
            tasks: [{ input: 'First stop?' }],
            judge: { releaseId: hidden, provider: 'Transit Lab' },
            rubric: 'Name the first stop',
          },
          200,
        );
      }
    }

    const versions = '/v1/benchmarks?subjectId=' + subjectId;
    const reports = versions + '&view=reports';
    const entries = versions + '&id=' + version.id;
    const read = async (path: string, anonymous = true) => {
      const response = await f.call('GET', path, undefined, { anonymous });
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      return response.value;
    };
    const invalid = async (path: string, cursor: string, anonymous = true) => {
      expect(await f.call('GET', path + '&cursor=' + cursor, undefined, { anonymous })).toMatchObject({
        status: 400,
        value: { code: 'invalid_cursor' },
      });
    };
    const lastReport = (await read(reports)).reports[11].id;
    const lastVersion = (await read(versions)).items[11].id;
    const lastRun = (await read(entries)).detail.runs[15].id;
    await grantAccountActions(
      f.system.kernel,
      nativeGrantor(f.system),
      { route: 0, id: GLOBAL_CONTEXT },
      f.author.actor.accountId,
      ['moderation:hide'],
    );
    await f.command('/v1/subjects/' + hidden + ':hide', { reason: 'Withhold the release' }, 200);

    const page = await read(reports);
    expect(page.reports).toEqual([]);
    expect(JSON.stringify(page)).not.toContain(lastReport);
    expect((await read(reports + '&cursor=' + page.nextCursor)).reports).toMatchObject([{ id: oldest.id }]);
    await invalid(reports, lastReport);
    await invalid(versions, page.nextCursor);
    await invalid(reports + '&releaseId=' + visible, page.nextCursor);
    await invalid(reports, page.nextCursor, false);
    const personal = (await read(reports, false)).nextCursor;
    const mine = '/v1/benchmarks?view=reports&mine=1';
    await invalid(mine, (await read('/v1/benchmarks?view=reports', false)).nextCursor, false);
    const submissions = await read(mine, false);
    expect(submissions.receipts).toHaveLength(12);
    expect((await read(mine + '&cursor=' + submissions.nextCursor, false)).receipts).toMatchObject([
      { id: oldest.id, available: true },
    ]);
    expect(await f.call('GET', reports + '&cursor=' + personal, undefined, { other: true })).toMatchObject({
      status: 400,
      value: { code: 'invalid_cursor' },
    });

    const directory = await read(versions);
    expect(directory.items).toEqual([]);
    expect(JSON.stringify(directory)).not.toContain(lastVersion);
    expect((await read(versions + '&cursor=' + directory.nextCursor)).items).toMatchObject([{ id: version.id }]);
    const evidence = await read(entries);
    expect(evidence.detail.runs).toEqual([]);
    expect(JSON.stringify(evidence)).not.toContain(lastRun);
    expect((await read(entries + '&cursor=' + evidence.nextCursor)).detail.runs).toMatchObject([
      { releaseId: visible },
    ]);
    await invalid(entries, directory.nextCursor);
    await invalid(versions + '&id=' + lastVersion, evidence.nextCursor);
    await invalid('/v1/benchmarks?id=' + version.id, evidence.nextCursor);
    await f.command(owner, { kind: 'withdrawReport', id: oldest.id }, 200);
    expect((await read(reports + '&cursor=' + page.nextCursor)).reports).toEqual([]);

    // Replace the topology witness in the fixture's isolated database, even though its rows did not move.
    await f.pool.query('SELECT core.refresh_partition_coverage()');
    expect(await f.call('GET', reports + '&cursor=' + page.nextCursor, undefined, { anonymous: true })).toMatchObject({
      status: 409,
      value: { code: 'stale_cursor' },
    });
  } finally {
    await f.close();
  }
}, 180000);
