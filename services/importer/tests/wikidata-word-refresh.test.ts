import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { BatchCommand, BatchWriteRequest } from '@rezics/definitions/bulk';
import entity from '../../../specs/fixtures/imports/wikidata/entity.json';
import { GLOBAL_CONTEXT } from '../src/api/public-bulk-client.ts';
import { runImportCli } from '../src/cli.ts';
import { sourceBatchWriter } from './support/source-import.ts';
import { reviewedSubjectFixture, sourceRecordMetadataFixture } from './transport-driver.ts';

function book(offset: number, amount: string) {
  const record = structuredClone(entity);
  record.lastrevid += offset;
  if (offset) record.labels.en.value = 'An unrelated title correction';
  const mainsnak = {
    snaktype: 'value',
    property: 'P6570',
    datatype: 'quantity',
    datavalue: { type: 'quantity', value: { amount, unit: '1' } },
  };
  return { ...record, claims: { ...record.claims, P6570: [{ type: 'statement', rank: 'normal', mainsnak }] } };
}

test('Wikidata refresh proposes only the changed word count for the bound Book across CLI restarts', async () => {
  const root = resolve(import.meta.dir, '../../../.temp');
  await mkdir(root, { recursive: true });
  const directory = await mkdtemp(join(root, 'wikidata-word-refresh-'));
  try {
    const dump = join(directory, 'book.jsonl');
    const key = join(directory, 'local.jwk');
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    await writeFile(key, JSON.stringify({ ...privateKey.export({ format: 'jwk' }), kid: randomUUID(), alg: 'ES256' }), {
      mode: 0o600,
    });
    const state = join(directory, 'state.sqlite');
    const args = [
      '--source',
      'wikidata',
      '--dump',
      dump,
      '--state',
      state,
      '--api',
      'https://api.importer.test',
      '--auth',
      'https://auth.importer.test',
      '--account-key',
      key,
      '--account',
      randomUUID(),
      '--client',
      'word-refresh-test',
    ];
    const subject = randomUUID();
    const batchWrite = sourceBatchWriter(subject);
    const metadata = sourceRecordMetadataFixture();
    const commands: BatchCommand[] = [];
    const current = reviewedSubjectFixture({
      id: subject,
      context: GLOBAL_CONTEXT,
      type: 'schema:Book',
      labels: {},
      statements: {},
    });
    let lock = false;
    let edition = false;
    let loseResponse = false;
    let lost: Awaited<ReturnType<typeof batchWrite>> | undefined;
    let reuse: string | undefined;
    const scopes: string[][] = [];
    let reads = 0;
    let fences = 0;
    const upstream = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      if (url.pathname === '/signin/key') {
        scopes.push(((await request.json()) as { scope: string[] }).scope);
        return Response.json({}, { headers: { 'set-cookie': 'session=local; Secure; HttpOnly' } });
      }
      if (url.pathname === '/token')
        return Response.json({ access_token: 'local-token', token_type: 'Bearer', expires_in: 300 });
      if (url.pathname === '/v1/source-records:setMetadata') return metadata.fetch(request);
      if (url.pathname === `/v1/subjects/${subject}` && request.method === 'GET') {
        if (url.searchParams.get('context') !== GLOBAL_CONTEXT || request.headers.has('authorization'))
          throw new Error('Expected a public Global read');
        reads++;
        return Response.json(edition ? { subject: { ...current.subject, type: 'bf:Instance' } } : current);
      }
      if (url.pathname === '/v1/sourceFences:check') {
        if (
          url.searchParams.get('source') === 'wikidata' &&
          url.searchParams.get('externalId') === entity.id &&
          url.searchParams.get('fieldGroup') === 'facts' &&
          request.headers.has('authorization')
        )
          fences++;
        const fenced = lock && url.searchParams.get('fieldGroup') === 'facts';
        return Response.json({ fenced, securityRevision: fenced ? '1' : null });
      }
      if (url.pathname !== '/v1/subjects:batchWrite') throw new Error('Unexpected importer request');
      const body = (await request.json()) as BatchWriteRequest;
      commands.push(...body.commands);
      if (reuse)
        return Response.json({
          results: [{ key: body.commands[0]!.key, status: 200, value: { candidate: reuse, revision: 99 } }],
        });
      if (loseResponse) {
        lost ??= await batchWrite(body);
        return Response.json({});
      }
      return Response.json(lost ?? (await batchWrite(body)));
    }) as typeof fetch;
    let output = '';
    const run = async (record: unknown, refresh = true, service = args) => {
      const rows = Array.isArray(record) ? record : [record];
      await writeFile(dump, rows.map((row) => JSON.stringify(row)).join('\n') + '\n', { mode: 0o600 });
      const argv = refresh ? [...service, '--refresh-word-count', entity.id] : service;
      const result = await runImportCli(argv, { fetch: upstream });
      expect(result.openHandles).toBe(0);
      output = result.stdout;
      return result.code;
    };

    const original = book(0, '+1450');
    expect(await run(original)).not.toBe(0);
    expect(commands).toHaveLength(0);
    expect(await run(original, false)).toBe(0);
    expect(commands.filter((command) => command.op === 'create')).toHaveLength(1);
    commands.length = 0;
    scopes.length = 0;
    metadata.requests.length = 0;
    reads = 0;
    fences = 0;
    const updated = book(2, '+1600');
    expect(await run(original)).toBe(0);
    expect(await run(book(1, '+1450'))).toBe(0);
    expect(await run([updated, original])).not.toBe(0);
    expect(await run({ ...updated, id: 'Q572' })).not.toBe(0);
    expect(await run(updated, true, [...args, '--source-alias', 'other'])).not.toBe(0);
    expect(commands).toHaveLength(0);
    expect(scopes).toHaveLength(0);
    expect(await run(updated)).toBe(0);
    const receipt = JSON.parse(output);
    expect(receipt).toMatchObject({
      kind: 'proposed-awaiting-review',
      subjectId: subject,
      candidate: expect.any(String),
      revision: 1,
      sourceRevision: updated.lastrevid,
    });
    expect(reads).toBe(1);
    expect(fences).toBe(1);
    expect(scopes).toEqual([['subject:batch_write', 'statement:propose', 'source_fence:read']]);
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({
      op: 'propose',
      subject,
      source: {
        source: 'wikidata',
        external_id: entity.id,
        record_revision: String(updated.lastrevid),
        field_group: 'facts',
      },
      statement: {
        property: { id: 'schema:wordCount' },
        value: { type: 'value', content: { amount: '+1600', unit: '1' } },
      },
    });
    expect(JSON.stringify(commands[0])).toContain(
      `https://www.wikidata.org/wiki/${entity.id}?oldid=${updated.lastrevid}`,
    );
    commands.length = 0;
    expect(await run(updated)).toBe(0);
    expect(await run(book(2, '+1601'))).not.toBe(0);
    expect(await run(book(1, '+1500'))).not.toBe(0);
    expect(await run({ ...entity, lastrevid: entity.lastrevid + 3 })).toBe(0);
    const ambiguous = book(4, '+1800');
    ambiguous.claims.P6570.push(book(4, '+1850').claims.P6570[0]!);
    expect(await run(ambiguous)).toBe(0);
    expect(await run(book(3, '+1700'))).not.toBe(0);
    expect(await run(book(5, '+1600'))).toBe(0);
    expect(reads).toBe(1);
    expect(fences).toBe(1);
    const zero = book(6, '+0');
    edition = true;
    expect(await run(zero)).not.toBe(0);
    edition = false;
    lock = true;
    fences = 0;
    expect(await run(zero)).not.toBe(0);
    expect(fences).toBe(1);
    expect(commands).toHaveLength(0);
    lock = false;
    loseResponse = true;
    expect(await run(zero)).not.toBe(0);
    const pending = commands[0];
    expect(pending).toMatchObject({ op: 'propose', statement: { value: { content: { amount: '+0' } } } });
    commands.length = 0;
    loseResponse = false;
    expect(await run(book(7, '+2000'))).not.toBe(0);
    expect(await run(zero, true, [...args.slice(0, -1), 'other-client'])).not.toBe(0);
    lock = true;
    expect(await run(zero)).not.toBe(0);
    lock = false;
    expect(commands).toHaveLength(0);
    expect(await run(zero)).toBe(0);
    expect(await run(zero)).toBe(0);
    expect(commands).toEqual([pending]);
    reuse = receipt.candidate;
    expect(await run(book(7, '+1600'))).toBe(0);
    expect(JSON.parse(output)).toMatchObject({ status: 'already-proposed', subjectId: subject, candidate: reuse });
    expect(JSON.parse(output)).not.toHaveProperty('revision');
    expect(metadata.requests).toHaveLength(0);
    const db = new Database(state, { readonly: true });
    try {
      const row = db.query('SELECT row_json FROM run_acknowledged').get() as { row_json: string };
      expect(JSON.parse(row.row_json).recordRevision).toBe(String(original.lastrevid));
    } finally {
      db.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
