import { expect, test } from 'bun:test';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { BatchWriteRequest } from '@rezics/definitions/bulk';
import { runImportCli } from '../src/cli.ts';
import { Importer } from '../src/runtime/importer.ts';
import { parseReviewedGameBindings, reviewedGameLookup } from '../src/runtime/reviewed-game-bindings.ts';
import { ImportSession, importOwnerIsBusy, readImportProcessIdentity } from '../src/runtime/import-session.ts';
import { createSourceRegistration } from '../src/providers/source-registry.ts';
import {
  STAGING_ACTIVE_GENERATION,
  STAGING_INCOMPATIBLE,
  captureFileIdentity,
} from '../src/runtime/staging-checkpoint.ts';
import { sourceRecordMetadataFixture } from './transport-driver.ts';
import { stagingTransport } from './support/batch-transport.ts';
import { observedSource } from './support/staging.ts';

const types = [
  { id: 11, type: 1, name: 'Book one' },
  { id: 12, type: 2, name: 'Anime two' },
  { id: 14, type: 4, platform: 4001, name: 'Game four' },
  { id: 13, type: 3, name: 'Soundtrack', date: '2024-04-01' },
  { id: 16, type: 6, name: 'Live film', platform: 6002, date: '2024-05' },
] as const;

function subject(row: (typeof types)[number], name: string = row.name) {
  return {
    id: row.id,
    type: row.type,
    name,
    name_cn: `中文 ${row.id}`,
    score: 8.2,
    score_details: { '8': 12 },
    rank: 4,
    ...('date' in row ? { date: row.date } : {}),
    ...('platform' in row ? { platform: row.platform } : {}),
  };
}

function dump(rows: readonly (typeof types)[number][] = types, rename?: (row: (typeof types)[number]) => string) {
  return rows.map((row) => JSON.stringify(subject(row, rename?.(row) ?? row.name))).join('\n') + '\n';
}

function identityOf(bytes: string, extra: Partial<Parameters<typeof captureFileIdentity>[0]> = {}) {
  return captureFileIdentity({
    compression: 'none',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: Buffer.byteLength(bytes),
    sourceAlias: 'bangumi',
    sourceKind: 'bangumi',
    converterRevision: createSourceRegistration('bangumi').converter_revision,
    disappearanceThreshold: 0.2,
    ...extra,
  });
}

async function* bytes(text: string) {
  yield new TextEncoder().encode(text);
}

async function interruptAfter(path: string, input: string, after: number, transport = stagingTransport().transport) {
  const controller = new AbortController();
  const first = observedSource('bangumi', (n) => {
    if (n === after + 1) {
      controller.abort(new DOMException('stop', 'AbortError'));
      throw controller.signal.reason;
    }
  });
  const importer = new Importer({ path, transport, observer: first.observer });
  const interrupted = await importer.runDump(first.registration, bytes(input), {
    signal: controller.signal,
    checkpoint: { action: 'acquire', identity: identityOf(input) },
  });
  return { importer, interrupted, conversions: first.conversions() };
}

test('checkpointed Bangumi staging resumes the same generation for every admitted type without ratings or prefix reconversion', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bangumi-staging-'));
  const input = dump();
  const f = stagingTransport();
  const { importer, interrupted, conversions } = await interruptAfter(`${dir}/state.sqlite`, input, 2, f.transport);
  try {
    expect(interrupted.status).toBe('interrupted');
    expect(interrupted.checkpointed).toBe(true);
    expect(interrupted.committedPrefix).toBe(2);
    expect(f.requests).toHaveLength(0);
    expect(conversions).toBe(3);
    const stored = importer.session.store.stagingCheckpoint('bangumi', interrupted.runId!);
    expect(stored?.identity.sourceKind).toBe('bangumi');
    expect(stored?.committedOrdinal).toBe(2);
    const prefix = importer.session.store.database
      .query('SELECT COUNT(*) AS n FROM run_staging_prefix WHERE source=? AND run_id=?')
      .get('bangumi', interrupted.runId!) as { n: number };
    expect(prefix.n).toBe(2);
  } finally {
    await importer.close();
  }
  const second = observedSource('bangumi', () => {});
  let verified = 0;
  let staged = 0;
  const resumed = new Importer({ path: `${dir}/state.sqlite`, transport: f.transport, observer: second.observer });
  try {
    const result = await resumed.runDump(second.registration, bytes(input), {
      checkpoint: { action: 'resume', generation: '1', identity: identityOf(input) },
      progress: {
        onVerifiedPrefix: (count) => (verified += count),
        onStaged: (count) => (staged += count),
      },
    });
    expect(result.status).toBe('committed');
    expect(second.conversions()).toBe(3);
    expect(verified).toBe(2);
    expect(staged).toBe(3);
    expect(f.requests.length).toBeGreaterThan(0);
    const body = JSON.stringify(f.requests);
    expect(body).not.toContain('score');
    expect(body).not.toContain('score_details');
    expect(body).not.toContain('"rank"');
    const created = f.requests.flatMap((request) =>
      request.commands.filter((command) => command.op === 'create').map((command) => command.subject.type),
    );
    expect(created.sort()).toEqual(
      ['schema:Book', 'schema:Movie', 'schema:MusicAlbum', 'schema:TVSeries', 'schema:VideoGame'].sort(),
    );
    expect(resumed.session.store.source('bangumi').count).toBe(5);
    expect(resumed.session.store.stagingCheckpoint('bangumi', '1')).toBeNull();
  } finally {
    await resumed.close();
    rmSync(dir, { recursive: true });
  }
});

test('Bangumi checkpoint rejects changed suffix, kind, alias, converter, missing projection and active capture', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bangumi-staging-fail-'));
  const input = dump();
  const identity = identityOf(input);
  const f = stagingTransport();
  const { importer, interrupted } = await interruptAfter(`${dir}/state.sqlite`, input, 2, f.transport);
  try {
    expect(interrupted.committedPrefix).toBe(2);
    const suffix = dump(types, (row) => (row.id === 16 ? 'Live filn' : row.name));
    expect(Buffer.byteLength(suffix)).toBe(Buffer.byteLength(input));
    const changed = await importer.runDump(createSourceRegistration('bangumi'), bytes(suffix), {
      checkpoint: { action: 'resume', generation: '1', identity: identityOf(suffix) },
    });
    expect(changed.status).toBe('invalid-dump');
    expect(changed.diagnostic).toBe(STAGING_INCOMPATIBLE);
    expect(importer.session.store.stagingCheckpoint('bangumi', '1')?.committedOrdinal).toBe(2);
    for (const extra of [
      { sourceKind: 'openlibrary' as const },
      { sourceAlias: 'community-bangumi' },
      { converterRevision: 'bangumi@4' },
      { disappearanceThreshold: 0.5 },
    ]) {
      const mismatch = await importer.runDump(createSourceRegistration('bangumi'), bytes(input), {
        checkpoint: { action: 'resume', generation: '1', identity: { ...identity, ...extra } },
      });
      expect(mismatch.status).toBe('invalid-dump');
    }
    importer.session.store.database
      .prepare('UPDATE run_entries SET projection_json=? WHERE source=? AND run_id=? AND record_key=?')
      .run('', 'bangumi', '1', '11');
    const missing = await importer.runDump(createSourceRegistration('bangumi'), bytes(input), {
      checkpoint: { action: 'resume', generation: '1', identity },
    });
    expect(missing.status).toBe('invalid-dump');
    expect(missing.diagnostic).toBe(STAGING_INCOMPATIBLE);
    const truncated = await importer.runDump(createSourceRegistration('bangumi'), bytes(input.slice(0, 40)), {
      checkpoint: { action: 'resume', generation: '1', identity },
    });
    expect(truncated.status).toBe('invalid-dump');
    expect(importer.session.store.stagingCheckpoint('bangumi', '1')?.committedOrdinal).toBe(2);
    const busy = await importer.runDump(createSourceRegistration('bangumi'), bytes(input), {
      checkpoint: { action: 'acquire', identity },
    });
    expect(busy.diagnostic).toBe(STAGING_ACTIVE_GENERATION);
    expect(f.requests).toHaveLength(0);
  } finally {
    await importer.close();
    rmSync(dir, { recursive: true });
  }
});

test('duplicate keys and a malformed trailing record cannot seal a shorter Bangumi catalogue', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bangumi-staging-tail-'));
  const f = stagingTransport();
  const duplicated = dump([types[0]!, types[1]!, types[0]!]);
  const { importer, interrupted } = await interruptAfter(`${dir}/dup.sqlite`, duplicated, 2, f.transport);
  try {
    expect(interrupted.committedPrefix).toBe(2);
    const resumed = await importer.runDump(createSourceRegistration('bangumi'), bytes(duplicated), {
      checkpoint: { action: 'resume', generation: '1', identity: identityOf(duplicated) },
    });
    expect(resumed.status).toBe('invalid-dump');
    expect(importer.session.store.stagingCheckpoint('bangumi', '1')?.committedOrdinal).toBe(2);
  } finally {
    await importer.close();
  }
  const broken = `${dump([types[0]!, types[1]!, types[2]!])}{"id":16,"type":6,"name":\n`;
  const second = await interruptAfter(`${dir}/tail.sqlite`, broken, 2, f.transport);
  try {
    expect(second.interrupted.committedPrefix).toBe(2);
    const resumed = await second.importer.runDump(createSourceRegistration('bangumi'), bytes(broken), {
      checkpoint: { action: 'resume', generation: '1', identity: identityOf(broken) },
    });
    expect(resumed.status).toBe('invalid-dump');
    expect(second.importer.session.store.stagingCheckpoint('bangumi', '1')?.committedOrdinal).toBeGreaterThanOrEqual(2);
    expect(f.requests).toHaveLength(0);
  } finally {
    await second.importer.close();
    rmSync(dir, { recursive: true });
  }
});

test('Bangumi checkpoint start treats a live or uninspectable owner as busy, and a PID reuse as recoverable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bangumi-staging-owner-'));
  const a = new ImportSession(`${dir}/state.sqlite`);
  const b = new ImportSession(`${dir}/state.sqlite`);
  try {
    const own = a.acquire('bangumi');
    if (own === 'busy') throw 0;
    expect(b.acquire('bangumi')).toBe('busy');
    a.release(own);
    expect(importOwnerIsBusy({ pid: process.pid, birth: 'not-a-birth' })).toBe(true);
    const priorBirth = readImportProcessIdentity().birth.replace(
      /:[0-9]+$/,
      (start) => `:${BigInt(start.slice(1)) + 1n}`,
    );
    a.store.database
      .prepare('INSERT INTO import_owners VALUES(?,?,?,?)')
      .run('bangumi', process.pid, priorBirth, 'old');
    const reused = a.acquire('bangumi');
    expect(reused).not.toBe('busy');
    if (reused !== 'busy') a.release(reused);
  } finally {
    a.close();
    b.close();
    rmSync(dir, { recursive: true });
  }
});

test('CLI interrupt names the Bangumi generation and resume finishes without importing ratings', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'bangumi-staging-cli-'));
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const keyPath = join(directory, 'key.jwk');
  const dumpPath = join(directory, 'bangumi.jsonl');
  const state = join(directory, 'state.sqlite');
  const account = '00000000-0000-4000-8000-000000000001';
  const origin = 'http://127.0.0.1:43180';
  const input = dump();
  await writeFile(
    keyPath,
    JSON.stringify({
      ...pair.privateKey.export({ format: 'jwk' }),
      kid: 'bangumi-staging',
      alg: 'ES256',
      key_ops: ['sign'],
    }),
    { mode: 0o600 },
  );
  await writeFile(dumpPath, input);
  const metadata = sourceRecordMetadataFixture();
  const f = stagingTransport();
  const bodies: string[] = [];
  const argv = (mode: 'checkpoint-staging' | 'resume-staging', generation = '1') => [
    '--source',
    'bangumi',
    '--dump',
    dumpPath,
    '--state',
    state,
    '--api',
    origin,
    '--auth',
    'https://auth.importer.test',
    '--account-key',
    keyPath,
    '--account',
    account,
    '--client',
    'local',
    ...(mode === 'resume-staging' ? ['--resume-staging', '--generation', generation] : ['--checkpoint-staging']),
  ];
  const fetchRemote = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === 'https://auth.importer.test') {
      if (url.pathname === '/signin/key')
        return Response.json({}, { headers: { 'set-cookie': 'session=scope; HttpOnly; Secure' } });
      if (url.pathname === '/token')
        return Response.json({ access_token: 'SCOPE_TOKEN', token_type: 'Bearer', expires_in: 300 });
    }
    const text = await request.clone().text();
    bodies.push(text);
    if (url.pathname === '/v1/source-records:setMetadata') return metadata.fetch(request);
    if (url.pathname === '/v1/sourceFences:check') return Response.json(await f.transport.readFence());
    expect(url.pathname).toBe('/v1/subjects:batchWrite');
    return Response.json(await f.transport.batchWrite(JSON.parse(text) as BatchWriteRequest));
  }) as unknown as typeof fetch;
  try {
    const controller = new AbortController();
    let conversions = 0;
    const interrupted = await runImportCli(argv('checkpoint-staging'), {
      signal: controller.signal,
      testOrigin: origin,
      observer: {
        onCoordinator({ registration }) {
          const convert = registration.convert.bind(registration);
          (registration as { convert: typeof convert }).convert = (record, context) => {
            if (!context.subjectId) conversions++;
            const result = convert(record, context);
            if (conversions === 2) controller.abort(new DOMException('stop', 'AbortError'));
            return result;
          };
        },
      },
      fetch: fetchRemote,
    });
    expect(interrupted.code).toBe(130);
    expect(interrupted.stderr).toContain('--resume-staging');
    expect(interrupted.stderr).toContain('generation 1');
    expect(interrupted.stderr).not.toContain('score');
    expect(f.requests).toHaveLength(0);
    conversions = 0;
    const resumed = await runImportCli(argv('resume-staging'), {
      testOrigin: origin,
      observer: {
        onCoordinator({ registration }) {
          const convert = registration.convert.bind(registration);
          (registration as { convert: typeof convert }).convert = (record, context) => {
            if (!context.subjectId) conversions++;
            return convert(record, context);
          };
        },
      },
      fetch: fetchRemote,
    });
    expect(resumed.code).toBe(0);
    expect(resumed.stdout).toContain('committedPrefix=5');
    expect(conversions).toBeGreaterThan(0);
    expect(bodies.join('\n')).not.toContain('"score"');
    expect(bodies.join('\n')).not.toContain('score_details');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a category change cannot rebind an existing game or apply tool metadata to it', async () => {
  const { transport, requests } = stagingTransport();
  const importer = new Importer({ path: ':memory:', transport });
  const source = createSourceRegistration('bangumi');
  const run = (platform: number) =>
    importer.runDump(source, bytes(JSON.stringify({ id: 14, type: 4, platform, name: 'Same title' }) + '\n'), {
      acquisitionMode: 'selected',
    });
  try {
    expect((await run(4001)).status).toBe('committed');
    const writes = requests.length;
    expect((await run(4002)).status).toBe('bulk-failed');
    expect(requests).toHaveLength(writes);
  } finally {
    await importer.close();
  }
});

test('approved game bindings are bounded, bijective work pairs and do not leak into other aliases', () => {
  const binding = { subjectId: '00000000-0000-4000-8000-000000000001', bangumiId: '3154', vndbId: 'v2002' };
  const lookup = reviewedGameLookup([binding])!;
  expect(lookup('vndb', 'v2002')).toEqual(binding);
  expect(lookup('bangumi', '3154')).toEqual(binding);
  expect(lookup('vndb', 'r2002')).toBeUndefined();
  expect(lookup('bangumi', '2002')).toBeUndefined();
  expect(() => lookup('custom', '3154')).toThrow();
  const other = { subjectId: '00000000-0000-4000-8000-000000000002', bangumiId: '13', vndbId: 'v4' };
  for (const key of ['subjectId', 'bangumiId', 'vndbId'] as const)
    expect(() => parseReviewedGameBindings([binding, { ...other, [key]: binding[key] }])).toThrow();
  for (const row of [
    { ...binding, vndbId: 'r2002' },
    { ...binding, bangumiId: '03154' },
    { ...binding, bangumiId: '9999999999999999' },
    { ...binding, title: 'implicit' },
  ])
    expect(() => parseReviewedGameBindings([row])).toThrow();
});

test('checkpoint resume refuses a changed operator binding on an already sealed prefix', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'bangumi-game-binding-'));
  const input = dump();
  const { transport, requests } = stagingTransport();
  const path = join(directory, 'state.sqlite');
  const { importer, interrupted } = await interruptAfter(path, input, 3, transport);
  await importer.close();
  const resumed = new Importer({
    path,
    transport,
    reviewedGameBindings: [{ subjectId: '00000000-0000-4000-8000-000000000014', bangumiId: '14', vndbId: 'v14' }],
  });
  try {
    const result = await resumed.runDump(createSourceRegistration('bangumi'), bytes(input), {
      checkpoint: { action: 'resume', generation: interrupted.runId!, identity: identityOf(input) },
    });
    expect(result.status).toBe('invalid-dump');
    expect(requests).toHaveLength(0);
  } finally {
    await resumed.close();
    rmSync(directory, { recursive: true });
  }
});
