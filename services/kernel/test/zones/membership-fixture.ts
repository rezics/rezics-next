import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import pg from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { ZoneStarter } from '@rezics/composition';
import { bootstrapGovernance } from '../../src/access/bootstrap-governance.ts';
import { bindCanonicalSourceWork } from '../../src/library/canonical-source-store.ts';
import { setupPresentation } from '../../src/presentation/setup.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { createWorkerAuthorization } from '../../src/work/authorization.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkContext } from '../../src/work/registry.ts';
import { prepareCollectionSource } from '../library/support/collection-source-preparation.ts';
import { createNativeLibraryWorkClient } from '../library/support/native-library-fixture-binding.ts';
import { openGrowthDatabase } from '../support/growth.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { testKernel } from '../support/test-kernel.ts';
import { workerTestEnv } from '../support/worker-env.ts';

export type Collection = { id: string; revision: number; title: string; membershipKind?: string };
type Zone = { id: string; revision: number };
type ZonePage = { subjects: { id: string }[]; next: string | null };
export const starter = (await Bun.file(
  new URL('../../../../packages/definitions/presentation/book/zone.json', import.meta.url),
).json()) as ZoneStarter;

/** Real HTTP and production Access. Only account provisioning is privileged fixture setup. */
export async function membershipFixture() {
  const db = await openGrowthDatabase();
  const links = linkProjection(db.pool);
  configureTestReceiptKeys(db.pool);
  await bootstrapRelease(db.pool, bundledRelease);
  await setupPresentation(db.pool);
  const owner = newId(0x6c41);
  await db.admin.query(
    `INSERT INTO access.account
     (route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch,membership_inverse_complete)
     VALUES ($1,$2,'actor','active',$2,false,1,true)`,
    [routeOf(owner), owner],
  );
  const viewer = newId(0x6c42);
  await db.admin.query(
    `INSERT INTO access.account
     (route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch,membership_inverse_complete)
     VALUES ($1,$2,'actor','active',$2,false,1,true)`,
    [routeOf(viewer), viewer],
  );
  await bootstrapGovernance(db.pool, owner);
  const signing = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(signing.publicKey)), kid: 'zone-membership', alg: 'ES256' };
  const scopes = [
    'subject:create',
    'subject:read',
    'presentation:read',
    'collection:create',
    'collection:read',
    'collection:update',
    'collection:delete',
    'zone:create',
    'zone:read',
    'zone:update',
    'zone:delete',
    'exposure:open',
    'moderation:takedown',
    'library_entry:read',
    'library_entry:update',
    'copy:create',
    'access:grant',
  ];
  async function bearer(accountId: string) {
    const issuedAt = Math.floor(Date.now() / 1000);
    return new SignJWT({
      client_id: 'web',
      scope: scopes.join(' '),
      authn_epoch: 1,
      auth_time: issuedAt,
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', kid: jwk.kid, typ: 'at+jwt' })
      .setIssuer('https://auth.zones.test')
      .setAudience('https://api.rezics.test')
      .setSubject(accountId)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 300)
      .sign(signing.privateKey);
  }
  const app = testKernel({
    pool: db.pool,
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(84)]]) },
    auth: {
      issuer: 'https://auth.zones.test',
      audience: 'https://api.rezics.test',
      jwksUrl: 'https://auth.zones.test/jwks',
      fetch: async () => Response.json({ keys: [jwk] }),
    },
    writeRate: {
      async spend() {
        return { allowed: true as const };
      },
    },
  });
  async function request(method: string, path: string, body?: unknown, publicRead: boolean | 'viewer' = false) {
    return app.handle(
      new Request(`https://kernel.test${path}`, {
        method,
        headers: {
          // Refresh legal five-minute credentials for long native growth setup and repetitions.
          ...(publicRead === true
            ? {}
            : { authorization: `Bearer ${await bearer(publicRead === 'viewer' ? viewer : owner)}` }),
          ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(randomUUID()) }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }
  async function json<T>(response: Response, status = 200): Promise<T> {
    // Do not turn an unavailable route or failed authorization into a cost sample.
    if (response.status !== status) {
      const problem: unknown = await response
        .clone()
        .json()
        .catch(() => null);
      const code = problem && typeof problem === 'object' && 'code' in problem ? problem.code : undefined;
      expect(response.status, typeof code === 'string' ? code : response.statusText).toBe(status);
    }
    return response.json() as Promise<T>;
  }
  await json(await request('POST', '/v1/platform/exposure/collections:open'));
  await json(await request('POST', '/v1/platform/exposure/zone_sources:open'));
  // Collection commands open another pool. Use the shared instrumented pool factory as in Collection HTTP tests.
  const NativePool = pg.Pool;
  pg.Pool = class extends NativePool {
    constructor(config?: pg.PoolConfig) {
      super(config);
      pg.Pool = NativePool;
      return db.openPool(config);
    }
  };
  try {
    await json(await request('POST', '/v1/collections', { title: 'Access control', visibility: 'public' }), 201);
  } finally {
    pg.Pool = NativePool;
  }
  const client = await createNativeLibraryWorkClient(db.pool);
  const source = { pool: db.pool, client, env: workerTestEnv(), clock: () => new Date() };
  const sourceContext: WorkContext = {
    ...source,
    queues: WORK_QUEUES,
    getAuthorization: () => createWorkerAuthorization(source),
    addEffects() {},
    addService() {},
  };
  try {
    await client.registerQueue('maintenance', WORK_QUEUES.maintenance);
    bindCanonicalSourceWork(sourceContext);
  } catch (error) {
    try {
      await client.close();
    } finally {
      await db.close();
    }
    throw error;
  }
  async function subject(label = 'Zone book', type = 'schema:Book') {
    const result = await json<{ subject: { id: string } }>(
      await request('POST', '/v1/subjects', { type, labels: { en: label } }),
      201,
    );
    const id = result.subject.id;
    const partition = partitionOf(routeOf(id)!);
    // Put the mounted fixture on the same current Link frontier as a served Subject.
    for (let step = 0; step < 200; step++) {
      const projected = await links.run(partition);
      if (projected.status === 'stopped') throw new Error(`Zone fixture Link stopped: ${projected.reason}`);
      if (projected.status === 'read' && projected.envelopes === 0) {
        await json(await request('GET', `/v1/subjects/${id}`, undefined, true));
        return id;
      }
      if (projected.status === 'busy') await Bun.sleep(5);
    }
    throw new Error(`Zone fixture Link did not catch up in partition ${partition}`);
  }
  async function collection(title = 'Mounted books', visibility = 'public') {
    return (
      await json<{ collection: Collection }>(await request('POST', '/v1/collections', { title, visibility }), 201)
    ).collection;
  }
  async function add(id: string, subjectId: string, note = 'PRIVATE-OCCURRENCE-NOTE') {
    return json(
      await request('POST', `/v1/collections/${id}/members`, { target: { family: 'subject', id: subjectId }, note }),
      201,
    );
  }
  async function zone(mounts: string[], scope: string[] = [], visibility = 'public') {
    return (
      await json<{ zone: Zone }>(
        await request('POST', '/v1/zones', {
          configuration: { ...starter, primaryLanguage: 'en', scope },
          mounts,
          visibility,
        }),
        201,
      )
    ).zone;
  }
  async function page(id: string, cursor: string | null = null, limit = 2, publicRead: boolean | 'viewer' = true) {
    const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
    let response = await request('GET', `/v1/zones/${id}/subjects?${query}`, undefined, publicRead);
    const seen = new Set<string>();
    for (let steps = 0; steps < 32 && response.status === 202; steps++) {
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const progress = (await response.json()) as { next?: string };
      expect(typeof progress.next).toBe('string');
      expect(seen.has(progress.next!)).toBe(false);
      seen.add(progress.next!);
      const continued = new URLSearchParams({ limit: String(limit), cursor: progress.next! });
      response = await request('GET', `/v1/zones/${id}/subjects?${continued}`, undefined, publicRead);
    }
    const result = await json<ZonePage>(response);
    expect(Array.isArray(result.subjects)).toBe(true);
    expect(result.subjects.length).toBeLessThanOrEqual(limit);
    expect(result.next === null || typeof result.next === 'string').toBe(true);
    if (result.next) expect(result.next.length).toBeLessThanOrEqual(4096);
    expect(result).not.toHaveProperty('total');
    expect(result).not.toHaveProperty('count');
    expect(JSON.stringify(result)).not.toContain('PRIVATE-OCCURRENCE-NOTE');
    return result;
  }
  async function expectSubjectPage(zoneId: string, subjectId: string) {
    type Read = { status: number; body: { subject?: { id: string } } };
    const page = await json<{ reads: Record<string, Read> }>(
      await request('POST', `/v1/zones/${zoneId}:readPage`, { target: { subject: subjectId } }, true),
    );
    expect(Object.values(page.reads)).toContainEqual(
      expect.objectContaining({
        status: 200,
        body: expect.objectContaining({ subject: expect.objectContaining({ id: subjectId }) }),
      }),
    );
  }
  async function all(id: string, initial: string | null = null, limit = 2) {
    const ids: string[] = [];
    const cursors = new Set<string>();
    let cursor = initial;
    for (let steps = 0; steps < 1024; steps++) {
      const result = await page(id, cursor, limit);
      for (const row of result.subjects) {
        expect(ids).not.toContain(row.id);
        ids.push(row.id);
      }
      if (result.next === null) return ids.sort();
      expect(cursors.has(result.next)).toBe(false);
      cursors.add(result.next);
      cursor = result.next;
    }
    throw new Error('Finite quiescent Zone traversal did not exhaust');
  }
  async function visibility(value: Collection, next: 'private' | 'public') {
    return (
      await json<{ collection: Collection }>(
        await request('PATCH', `/v1/collections/${value.id}`, { revision: value.revision, visibility: next }),
      )
    ).collection;
  }
  async function suppress(id: string) {
    await json(
      await request('POST', `/v1/subjects/${id}:takedown`, {
        notice: { complaint: 'Membership disclosure fixture', received_at: '2026-01-01T00:00:00Z' },
      }),
    );
  }
  return {
    db,
    owner,
    viewer,
    request,
    json,
    subject,
    collection,
    add,
    prepareSource: (collectionId: string) => prepareCollectionSource(sourceContext, owner, collectionId),
    zone,
    page,
    expectSubjectPage,
    all,
    visibility,
    suppress,
    async close() {
      try {
        await client.close();
      } finally {
        await db.close();
      }
    },
  };
}
