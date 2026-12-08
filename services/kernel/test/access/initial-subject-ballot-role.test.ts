import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { actionCatalogue } from '../../src/http/request.ts';
import { GLOBAL_CONTEXT, bootstrapRelease } from '../../src/semantic/definitions.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { createRealAccess } from '../semantic/real-access.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { advanceCurrentResourceRoles } from '../../src/access/current-resource-roles-work.ts';
import { readCurrentResourceRoleCandidates } from '../../src/access/current-resource-roles.ts';
import { mintReadTime, releaseOperationalTime } from '../../src/command/command.ts';

const role = 'semantic.subject.classification_ballot_standing';
const active = { kind: 'active_accounts' } as const;
const actions = [
  'subject:create',
  'subject:read',
  'access:grant',
  'classification_ballot:set',
  'classification_ballot:read_own',
];

test('initial ballot authority survives erasure of creator attribution, enumerates and mutates the exact interval', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { database } = fixture;
  try {
    await bootstrapRelease(database.pool, bundledRelease);
    const access = await createRealAccess(database.admin, { manager: newId(0x6b11), voter: newId(0x6b12) }, actions, {
      credentialClock: () => new Date(Date.now() - 1_000),
    });
    const app = createKernel({
      pool: database.pool,
      access: access.access,
      receiptKeys: testReceiptKeys(),
      routeKey: new Uint8Array(32).fill(71),
      writeRate: access.writeRate,
    });
    await access.grant({ route: routeOf(GLOBAL_CONTEXT)!, id: GLOBAL_CONTEXT }, 'manager', 'subject:create');
    const request = (
      persona: 'manager' | 'voter',
      method: string,
      path: string,
      body?: unknown,
      key = crypto.randomUUID(),
    ) =>
      app.handle(
        new Request(`http://kernel.test${path}`, {
          method,
          headers: {
            authorization: `Bearer ${access.bearer(persona)}`,
            ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(key) }),
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    const expectStatus = async (response: Response, status: number) => {
      expect(response.status, await response.clone().text()).toBe(status);
      return response.json();
    };
    const concept = (
      await expectStatus(
        await request('manager', 'POST', '/v1/subjects', {
          type: 'skos:Concept',
          labels: { en: 'Concept for the standing ballot' },
        }),
        201,
      )
    ).subject.id as string;
    await access.grant({ route: routeOf(concept)!, id: concept }, 'voter', 'subject:read');
    const book = (
      await expectStatus(
        await request('manager', 'POST', '/v1/subjects', {
          type: 'schema:Book',
          labels: { en: 'Book with a birth ballot grant' },
          statements: {
            'schema:keywords': [
              {
                property: { id: 'schema:keywords' },
                value: { type: 'value', content: concept },
                qualifiers: [],
              },
            ],
          },
        }),
        201,
      )
    ).subject;
    const resource = { route: routeOf(book.id)!, id: book.id as string };
    for (const action of actions.slice(1)) await access.grant(resource, 'manager', action);
    await access.grant(resource, 'voter', 'subject:read');
    const associationId = book.statements['schema:keywords'][0].id as string;
    const route = `/v1/subjects/${resource.id}/classification-associations/${associationId}/assessment`;
    const assessment = { assessment: 'support', falsePositive: false };
    const list = async () => {
      const page = await expectStatus(await request('manager', 'GET', `/v1/grants?resourceId=${resource.id}`), 200);
      return page.grants.filter((grant: { role: string | null }) => grant.role === role);
    };
    const native = async () =>
      (
        await database.admin.query(
          `SELECT ballot_role_key::text AS key, ballot_role_revoked AS revoked,
         (SELECT count(*)::integer FROM access.resource_role_grant g
          WHERE g.route=i.route AND g.resource_id=i.resource_id AND g.grant_role=$3) AS explicit
       FROM access.resource_initialization i WHERE i.route=$1 AND i.resource_id=$2`,
          [resource.route, resource.id, role],
        )
      ).rows[0];

    // Every ballot authorization for this voter comes from the initial interval.
    expect(await native()).toEqual({ key: expect.any(String), revoked: false, explicit: 0 });
    const nativeAccess = access.access({ actions: actionCatalogue(app) });
    const trusted = newId(resource.route);
    await database.admin.query(
      `INSERT INTO access.resource_initialization(route,resource_id,resource_type)
       VALUES ($1,$2,'semantic.subject')`,
      [resource.route, trusted],
    );
    const batchAllowed = async (ids: readonly string[], action: string) => {
      const context = { pool: database.pool, deadline: Date.now() + 30_000 };
      const voter = await nativeAccess.authenticate(access.bearer('voter'), context);
      const page = { route: resource.route, resourceType: 'semantic.subject', ids };
      const evidence = await nativeAccess.preparePage!(voter, action, page, context);
      return nativeAccess.authorizePage!(database.pool, voter, action, page, evidence);
    };
    for (const action of actions.slice(3)) {
      expect(await batchAllowed([resource.id], action)).toBe(true);
      expect(await batchAllowed([resource.id, trusted], action)).toBe(false);
    }
    const [standing] = await list();
    expect(standing).toMatchObject({
      kind: 'role',
      state: 'active',
      subject: active,
      actions: actions.slice(3).sort(),
    });
    await expectStatus(await request('voter', 'PUT', route, assessment), 200);
    await expectStatus(await request('voter', 'GET', route), 200);
    // Use the same native attribution change as Access erasure.
    await database.admin.query(
      'UPDATE access.resource_initialization SET creator_id=NULL,initialized_at=NULL WHERE route=$1 AND resource_id=$2',
      [resource.route, resource.id],
    );
    expect(await list()).toEqual([standing]);
    await expectStatus(await request('voter', 'GET', route), 200);

    for (let batch = 0; batch < 12; batch++) {
      const touched = await advanceCurrentResourceRoles(database.pool);
      if (batch > 1 && touched === 0) break;
    }
    const client = await database.pool.connect();
    try {
      const at = await mintReadTime(client);
      try {
        const page = await readCurrentResourceRoleCandidates(client, {
          subject: active,
          grantRole: role,
          at,
          after: null,
          limit: 20,
        });
        expect(page.status).toBe('ready');
        if (page.status !== 'ready') throw new Error('Ballot directory did not advance');
        expect(page.items).toContainEqual({
          route: resource.route,
          resourceId: resource.id,
          intervalKey: (await native()).key,
        });
      } finally {
        releaseOperationalTime(at);
      }
    } finally {
      client.release();
    }

    const revoke = { resource, subject: active, role, valid: standing.valid };
    const authorityEpoch = async () => {
      const { rows } = await database.admin.query<{ epoch: string }>(
        'SELECT epoch::text FROM core.publication_authority_epoch WHERE home_no=$1',
        [partitionOf(resource.route)],
      );
      return BigInt(rows[0]!.epoch);
    };
    const beforeRevocation = await authorityEpoch();
    await expectStatus(await request('manager', 'POST', '/v1/roleGrants:revoke', revoke), 200);
    expect(await authorityEpoch()).toBe(beforeRevocation + 1n);
    expect(await list()).toEqual([]);
    expect(await native()).toEqual({ key: expect.any(String), revoked: true, explicit: 0 });
    expect((await request('voter', 'PUT', route, assessment)).status).toBe(404);
    expect((await request('voter', 'GET', route)).status).toBe(404);
    for (const action of actions.slice(3)) expect(await batchAllowed([resource.id], action)).toBe(false);
    await expectStatus(await request('manager', 'POST', '/v1/roleGrants', { ...revoke, valid: '(,)' }), 201);
    expect((await list()).map(({ valid }: { valid: string }) => valid)).toEqual(['(,)']);
    expect(await native()).toEqual({ key: expect.any(String), revoked: true, explicit: 1 });
    await expectStatus(await request('voter', 'PUT', route, assessment), 200);
    await expectStatus(await request('voter', 'GET', route), 200);
  } finally {
    await fixture.close();
  }
}, 120_000);
