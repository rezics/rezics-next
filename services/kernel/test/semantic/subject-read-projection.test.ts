import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Subject } from '../../../../specs/semantic-driver.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/contract.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createSemanticDriver } from './outcome-driver.ts';

test('ordinary public Subject reads prepare until the disclosed or retracted relation projection catches up', async () => {
  const driver = await createSemanticDriver(({ requestDeadlineMs: _fixtureDeadline, ...config }) =>
    createKernel(config),
  );
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => driver.fixtures.handle(request),
  });
  const key = () => ({ 'idempotency-key': JSON.stringify(randomUUID()) });
  const read = async (id: string) => {
    const response = await fetch(new URL('/v1/subjects/' + id, server.url), {
      headers: { 'accept-language': 'en' },
    });
    return { response, body: (await response.json()) as { subject?: Subject } };
  };
  const candidates = (body: { subject?: Subject }) =>
    (body.subject!.statements['rezics:penNameOf'] ?? []).map((statement: { id: string }) => statement.id);
  const preparing = (result: Awaited<ReturnType<typeof read>>) => {
    expect(result.response.status, JSON.stringify(result.body)).toBe(503);
    expect(result.body).toMatchObject({ code: 'semantic_not_ready', retryable: true, effect_status: 'not_applicable' });
    expect(result.response.headers.get('retry-after')).toBe('1');
    expect(result.response.headers.get('cache-control')).toBe('private, no-store');
    expect(result.body).not.toHaveProperty('subject');
  };
  try {
    const owner = await driver.fixtures.person('editor');
    const target = await ensureAccountAgent(driver.fixtures.pool, {
      account: owner,
      kind: 'person',
      name: 'Consent owner',
    });
    const created = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      {
        type: 'schema:Person',
        labels: { en: 'Consent holder' },
      },
      key(),
    );
    expect(created.status).toBe(201);
    const id = (created.body.subject as { id: string }).id;
    const proposed = await driver.request(
      'editor',
      'POST',
      `/v1/subjects/${id}/candidates`,
      {
        statement: {
          property: { id: 'rezics:penNameOf' },
          value: { type: 'value', content: target.subject.id },
          qualifiers: [],
          references: [],
        },
      },
      key(),
    );
    expect(proposed.status).toBe(201);
    const candidate = proposed.body.candidate as string;
    const before = await read(id);
    expect(before.response.status).toBe(200);
    expect(candidates(before.body)).toEqual([]);

    await driver.projection('paused');
    const disclosed = await driver.request('editor', 'POST', `/v1/statements/${candidate}/disclose`, undefined, key());
    expect(disclosed.status).toBe(200);
    expect(disclosed.body).toEqual({ candidate, disclosed: true });
    preparing(await read(id));
    expect((await read('00000000-0000-4000-8000-000000000000')).response.status).toBe(404);
    await driver.projection('running');
    const visible = await read(id);
    expect(visible.response.status).toBe(200);
    expect(candidates(visible.body)).toEqual([candidate]);

    await driver.projection('paused');
    const retracted = await driver.request('editor', 'POST', `/v1/statements/${candidate}/retract`, undefined, key());
    expect(retracted.status).toBe(200);
    expect(retracted.body).toEqual({ candidate, retracted: true });
    preparing(await read(id));
    await driver.projection('running');
    const hidden = await read(id);
    expect(hidden.response.status).toBe(200);
    expect(candidates(hidden.body)).toEqual([]);
    expect(
      (await driver.request('editor', 'POST', `/v1/statements/${candidate}/disclose`, undefined, key())).status,
    ).toBe(409);
  } finally {
    await server.stop(true);
    await driver.close();
  }
}, 120_000);

test('ordinary anonymous Book Detail reads one exactly witnessed birth keyword before Link projection', async () => {
  const driver = await createSemanticDriver(({ requestDeadlineMs: _fixtureDeadline, ...config }) =>
    createKernel(config),
  );
  const { pool, runtime } = driver.fixtures;
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: driver.fixtures.handle });
  const key = (value: string = randomUUID()) => ({ 'idempotency-key': JSON.stringify(value) });
  const statement = (property: string, content: unknown) => ({
    property: { id: property },
    value: { type: 'value', content },
  });
  const read = async (id: string) => {
    const response = await fetch(new URL('/v1/subjects/' + id, server.url), {
      headers: { 'accept-language': 'zh-Hant,en' },
    });
    return { status: response.status, body: (await response.json()) as { subject?: Subject; code?: string } };
  };
  try {
    const editor = await driver.fixtures.person('editor');
    const routeKey = Buffer.from(runtime.routeKey, 'base64url');
    const tags: string[] = [];
    for (const label of ['One native keyword', 'Another native keyword']) {
      const tag = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type: 'skos:Concept', labels: { en: label } },
        key(),
      );
      expect(tag.status).toBe(201);
      tags.push((tag.body.subject as Subject).id);
    }
    await driver.projection('paused');
    // Choose distinct quiet homes so an unrelated fixture write cannot become required Link work.
    const choices = Array.from({ length: 24 }, () => randomUUID()).map((value) => ({
      value,
      home: partitionOf(subjectTarget(routeKey, editor.accountId, value).route),
    }));
    const { rows: quiet } = await pool.query<{ partition_no: number }>(
      `SELECT p.partition_no FROM core.partition p
       WHERE p.partition_no=ANY($1::integer[]) AND p.epoch=1 AND p.position=0 AND p.write_state='active'
         AND NOT EXISTS (SELECT FROM core.consumer_checkpoint c
           WHERE c.partition_no=p.partition_no AND c.consumer='semantic_links')`,
      [choices.map(({ home }) => home)],
    );
    expect(quiet.length).toBeGreaterThanOrEqual(3);
    const [emptyHome, multipleHome, populatedHome] = quiet.map(({ partition_no }) => partition_no);
    const create = async (
      keywordCount: number,
      home: number,
      receipt: string = choices.find((choice) => choice.home === home)!.value,
    ) => {
      const answer = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        {
          type: 'schema:Book',
          labels: { en: 'Native birth proof', 'zh-hant': '新書' },
          statements: {
            'schema:keywords': tags.slice(0, keywordCount).map((tag) => statement('schema:keywords', tag)),
            'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
          },
        },
        key(receipt),
      );
      expect(answer.status, JSON.stringify(answer.body)).toBe(201);
      const id = (answer.body.subject as Subject).id;
      expect(partitionOf(routeOf(id)!)).toBe(home);
      return id;
    };
    const exact = await create(1, emptyHome!);
    const multiple = await create(2, multipleHome!);
    const neighbour = await create(1, populatedHome!);
    const checkpoint = async (home: number) =>
      (
        await pool.query<{ position: string }>(
          `SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer='semantic_links'`,
          [home],
        )
      ).rows[0]?.position;
    const waitForCheckpoint = async (home: number, position: bigint) => {
      const deadline = Date.now() + 5_000;
      while (BigInt((await checkpoint(home)) ?? 0) < position && Date.now() < deadline) await Bun.sleep(20);
      expect(BigInt((await checkpoint(home)) ?? 0) >= position).toBe(true);
    };
    expect(await checkpoint(emptyHome!)).toBeUndefined();
    const live = await read(exact);
    expect(live.status, JSON.stringify(live.body)).toBe(200);
    expect(live.body.subject?.statements['schema:keywords']?.[0]?.value).toMatchObject({
      type: 'value',
      content: tags[0],
    });
    expect(live.body.subject?.statements['schema:wordCount']).toHaveLength(1);
    expect(await checkpoint(emptyHome!)).toBeUndefined();
    const signed = await driver.fixtures.send(editor, 'GET', `/v1/subjects/${exact}`);
    expect(signed).toMatchObject({ status: 503, body: { code: 'semantic_not_ready' } });
    expect(await read(multiple)).toMatchObject({ status: 503, body: { code: 'semantic_not_ready' } });

    await driver.projection('running');
    await waitForCheckpoint(emptyHome!, 1n);
    await waitForCheckpoint(populatedHome!, 1n);
    expect(await read(exact)).toEqual(live);
    const baseline = await read(neighbour);
    expect(baseline.status).toBe(200);
    expect(baseline.body.subject?.statements['schema:keywords']?.[0]?.value).toMatchObject({ content: tags[0] });

    const extraKeys = [];
    for (let attempt = 0; extraKeys.length < 2 && attempt < 100_000; attempt++) {
      const value = `book-detail-predecessor-${attempt}`;
      if (partitionOf(subjectTarget(routeKey, editor.accountId, value).route) === populatedHome) extraKeys.push(value);
    }
    expect(extraKeys).toHaveLength(2);
    await driver.projection('paused');
    // Processing the first relation can also publish its own position.
    // Count new originals relative to the actual settled home.
    const {
      rows: [settled],
    } = await pool.query<{ position: string }>('SELECT position::text FROM core.partition WHERE partition_no=$1', [
      populatedHome!,
    ]);
    const predecessor = settled!.position;
    expect(BigInt(predecessor)).toBeGreaterThanOrEqual(1n);
    expect(await checkpoint(populatedHome!)).toBe(predecessor);
    const successor = await create(1, populatedHome!, extraKeys[0]!);
    const beforeProjection = await read(successor);
    expect(beforeProjection.status, JSON.stringify(beforeProjection.body)).toBe(200);
    expect(await checkpoint(populatedHome!)).toBe(predecessor);
    const twoBehind = await create(1, populatedHome!, extraKeys[1]!);
    // A new holder sharing both the home and keyword leaves the original
    // Detail unchanged. It cannot lend its proof to either pending holder.
    expect(await read(neighbour)).toEqual(baseline);
    expect(await checkpoint(populatedHome!)).toBe(predecessor);
    expect(await read(successor)).toMatchObject({ status: 503, body: { code: 'semantic_not_ready' } });
    expect(await read(twoBehind)).toMatchObject({ status: 503, body: { code: 'semantic_not_ready' } });
    await driver.projection('running');
    await waitForCheckpoint(populatedHome!, BigInt(predecessor) + 2n);
    expect(await read(neighbour)).toEqual(baseline);
    expect(await read(successor)).toEqual(beforeProjection);
  } finally {
    server.stop(true);
    await driver.close();
  }
}, 120_000);
