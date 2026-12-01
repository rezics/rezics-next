import { afterAll, beforeAll, expect, test } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Pool } from 'pg';
import { readActionGrantOperands } from '../../src/access/action-grant-operands.ts';
import { createAccess } from '../../src/access/factory.ts';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { ACTIVE_ACCOUNTS } from '../../src/access/grant-subject.ts';
import { readModerationAccessCandidates } from '../../src/access/moderation-access-candidates.ts';
import { mintReadTime } from '../../src/command/command.ts';
import { newId, routeOf } from '../../src/route/route.ts';

import { openIsolatedDatabase } from '../support/isolated-database.ts';

let fixture: Awaited<ReturnType<typeof openIsolatedDatabase>>;
let pool: Pool;
beforeAll(async () => {
  fixture = await openIsolatedDatabase();
  pool = new Pool({ connectionString: fixture.url });
  await pool.query('TRUNCATE access.resource_grant, access.resource_role_grant, access.resource_denial CASCADE');
});
afterAll(async () => {
  try {
    await pool?.end();
  } finally {
    await fixture?.close();
  }
});

test('candidate operands use the original credential and exact assignment and membership proofs', async () => {
  const actorId = newId(0x9870);
  const principalId = newId(0x9871);
  const organizationId = newId(0x9872);
  const requestId = newId(0x9871);
  const action = 'moderation:read_reports';
  const issued = Math.floor(Date.now() / 1000);
  const expires = issued + 180;
  const kernelAt = new Date(issued * 1000 + 30_000);
  const membershipChange = new Date(kernelAt.getTime() + 15_000).toISOString();
  const assignmentEnd = new Date(kernelAt.getTime() + 40_000).toISOString();
  const clock = () => kernelAt;
  const issuer = 'https://auth.example.test';
  const audience = 'https://kernel.example.test';
  const pair = await generateKeyPair('ES256', { extractable: true });
  const key = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'ES256' };
  const access = createAccess({
    actions: new Map([
      [action, { anonymous: false }],
      ['board:read', { anonymous: true }],
      ['realm:read', { anonymous: true }],
    ]),
    resourceRoles: { roles: { 'test.realm.reader': ['realm:read'] }, types: {} },
    clock,
    auth: {
      issuer,
      audience,
      jwksUrl: `${issuer}/.well-known/jwks.json`,
      fetch: async () => Response.json({ keys: [key] }),
    },
  });
  await pool.query(
    `INSERT INTO access.account(route,account_id,kind,state,minimum_authn_epoch,transaction_id,membership_inverse_complete)
     SELECT r.route,r.id,r.kind,'active',1,r.id,true
     FROM unnest($1::integer[],$2::uuid[],$3::text[]) AS r(route,id,kind)`,
    [
      [actorId, principalId, organizationId].map(routeOf),
      [actorId, principalId, organizationId],
      ['actor', 'actor', 'organization'],
    ],
  );
  await pool.query(
    `INSERT INTO access.membership_inverse(route,account_id,kind,group_id,reservation_id,transaction_id)
     VALUES($1,$2,'organization',$3,$4,$4)`,
    [routeOf(principalId), principalId, organizationId, newId(routeOf(principalId)!)],
  );
  await pool.query(
    `INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id)
     VALUES($1,$2,$3,'member',tstzrange(NULL,$4,'[)'),$5),($1,$2,$3,'owner',tstzrange($4,NULL,'[)'),$5)`,
    [routeOf(organizationId), organizationId, principalId, membershipChange, newId(routeOf(organizationId)!)],
  );
  await pool.query(
    `INSERT INTO access.principal_assignment(route,principal_id,request_id,assigned_actor_id,creator_principal_id,
       valid,issued_valid,transaction_id)
     VALUES($1,$2,$3,$4,$2,tstzrange(NULL,$5,'[)'),tstzrange(NULL,$5,'[)'),$3)`,
    [routeOf(principalId), principalId, requestId, actorId, assignmentEnd],
  );
  const token = (scope: string) =>
    new SignJWT({
      client_id: 'web',
      scope,
      authn_epoch: 1,
      auth_time: issued,
      amr: ['pwd'],
      requested_by: `urn:rezics:request:${principalId}:${requestId}`,
    })
      .setProtectedHeader({ alg: 'ES256', kid: key.kid, typ: 'at+jwt' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(actorId)
      .setIssuedAt(issued)
      .setExpirationTime(expires)
      .sign(pair.privateKey);
  const context = { pool, deadline: Date.now() + 30_000 };
  const actor = await access.authenticate(await token(action), context);
  const time = await mintReadTime(pool, clock);
  const input = { actor, action, time, context };
  const result = await readActionGrantOperands(access, input);
  expect(result).not.toBeNull();
  expect(result?.time).toBe(time);
  expect(result).toMatchObject({ principalId, globalReach: true });
  expect(result?.subjects).toEqual(
    expect.arrayContaining([
      { kind: 'account', id: actorId },
      { kind: 'account', id: principalId },
      ACTIVE_ACCOUNTS,
      { kind: 'organization', id: organizationId, role: 'member' },
    ]),
  );
  expect(result?.subjects).toHaveLength(4);
  expect(result?.memberships.map(({ accountId, subject, member }) => [accountId, subject.role, member])).toEqual([
    [principalId, 'owner', false],
    [principalId, 'member', true],
  ]);
  const boundaries = await pool.query<{ instant: Date }>(
    'SELECT upper(valid) AS instant FROM unnest($1::tstzrange[]) WITH ORDINALITY AS v(valid,n) ORDER BY n',
    [[result?.assignmentValid, ...result!.memberships.map(({ valid }) => valid)]],
  );
  expect(boundaries.rows.map(({ instant }) => instant.toISOString())).toEqual([
    assignmentEnd,
    membershipChange,
    membershipChange,
  ]);
  expect(result?.credentialValidUntil).toBeGreaterThan(kernelAt.getTime() + 120_000);
  expect(result?.credentialValidUntil).toBeLessThanOrEqual(kernelAt.getTime() + 180_000);
  expect(result?.validUntil).toBe(Date.parse(membershipChange));
  const later = await mintReadTime(pool, () => new Date(kernelAt.getTime() + 1_000));
  expect((await readActionGrantOperands(access, { ...input, time: later }))?.operandWitness).toBe(
    result?.operandWitness,
  );
  const atBoundary = await mintReadTime(pool, () => new Date(membershipChange));
  const transitioned = await readActionGrantOperands(access, { ...input, time: atBoundary });
  expect(transitioned?.operandWitness).not.toBe(result?.operandWitness);
  expect(transitioned?.subjects).toContainEqual({ kind: 'organization', id: organizationId, role: 'owner' });
  expect(transitioned?.validUntil).toBe(Date.parse(assignmentEnd));
  await pool.query(`DO $$ BEGIN
    FOR step IN 1..100 LOOP EXIT WHEN NOT access.advance_current_action_grants(); END LOOP;
    FOR step IN 1..100 LOOP
      PERFORM access.advance_current_resource_roles();
      EXIT WHEN (SELECT complete FROM access.current_resource_role_install WHERE singleton)
        AND (SELECT complete FROM access.current_resource_role_subject_install WHERE singleton);
    END LOOP;
  END $$`);
  const earlyBoard = newId(0x2460);
  const lateBoard = newId(0x2461);
  async function grant(resourceId: string, ids: string[]) {
    await pool.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
       SELECT $1,$2,subject,$3,'(,)'::tstzrange,$4 FROM unnest($5::uuid[]) subject`,
      [routeOf(resourceId), resourceId, action, newId(routeOf(resourceId)!), ids],
    );
  }
  await grant(earlyBoard, [actorId, principalId]);
  await grant(lateBoard, [actorId]);
  const directory = { actor, context, at: time, after: null, limit: 1 };
  const firstPage = await readModerationAccessCandidates(access, directory);
  expect(firstPage).toMatchObject({
    status: 'ready',
    mode: 'grants',
    items: [{ route: 0x2460, resourceId: earlyBoard }],
    next: [0x2460, earlyBoard],
    validUntil: Date.parse(membershipChange),
  });
  if (firstPage.status !== 'ready') throw new Error('Expected native grant directory');
  expect(await readModerationAccessCandidates(access, { ...directory, after: firstPage.next })).toMatchObject({
    status: 'ready',
    mode: 'grants',
    epoch: firstPage.epoch,
    items: [{ resourceId: lateBoard }],
    next: null,
  });
  await grant(PLATFORM_RESOURCE.id, [principalId]);
  expect(await readModerationAccessCandidates(access, directory)).toHaveProperty('mode', 'grants');
  await grant(PLATFORM_RESOURCE.id, [actorId]);
  const global = await readModerationAccessCandidates(access, directory);
  expect(global).toMatchObject({ status: 'ready', mode: 'inventory', items: [], next: null });
  const denialEnd = new Date(kernelAt.getTime() + 5_000).toISOString();
  await pool.query(
    `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
     VALUES(0,$1,$2,$3,'resource',tstzrange(NULL,$4,'[)'),$5)`,
    [PLATFORM_RESOURCE.id, actorId, action, denialEnd, newId(0)],
  );
  const deniedGlobal = await readModerationAccessCandidates(access, directory);
  expect(deniedGlobal).toMatchObject({ status: 'ready', mode: 'grants', validUntil: Date.parse(denialEnd) });
  if (global.status !== 'ready' || deniedGlobal.status !== 'ready') throw new Error('Expected exact native frontiers');
  expect(deniedGlobal.epoch).not.toBe(global.epoch);
  const denialExpired = await mintReadTime(pool, () => new Date(denialEnd));
  expect(await readModerationAccessCandidates(access, { ...directory, at: denialExpired })).toHaveProperty(
    'mode',
    'inventory',
  );

  const boardReadStart = new Date(kernelAt.getTime() + 3_000).toISOString();
  const realmReadStart = new Date(kernelAt.getTime() + 2_000).toISOString();
  await pool.query(
    `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
     VALUES($1,$2,$3,'board:read',tstzrange($4,NULL,'[)'),$5)`,
    [routeOf(earlyBoard), earlyBoard, actorId, boardReadStart, newId(routeOf(earlyBoard)!)],
  );
  const realm = newId(0x4720);
  await pool.query(
    `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
     VALUES($1,$2,$3,'test.realm.reader',tstzrange($4,NULL,'[)'),$5)`,
    [routeOf(realm), realm, actorId, realmReadStart, newId(routeOf(realm)!)],
  );
  const boardReader = await access.authenticate(await token(`${action} board:read`), context);
  const realmReader = await access.authenticate(await token(`${action} board:read realm:read`), context);
  for (const [viewer, boundary] of [
    [actor, denialEnd],
    [boardReader, boardReadStart],
    [realmReader, realmReadStart],
  ] as const) {
    expect(await readModerationAccessCandidates(access, { ...directory, actor: viewer })).toMatchObject({
      status: 'ready',
      validUntil: Date.parse(boundary),
    });
  }
  const realmDenialEnd = new Date(kernelAt.getTime() + 1_000).toISOString();
  await pool.query(
    `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
     VALUES($1,$2,$3,'realm:read','resource',tstzrange(NULL,$4,'[)'),$5)`,
    [routeOf(realm), realm, actorId, realmDenialEnd, newId(routeOf(realm)!)],
  );
  expect(await readModerationAccessCandidates(access, directory)).toMatchObject({
    status: 'ready',
    validUntil: Date.parse(realmDenialEnd),
  });

  expect(await readActionGrantOperands(access, { ...input, actor: { ...actor } })).toBeNull();
  expect(await readActionGrantOperands(access, { ...input, action: 'account:manage' })).toBeNull();
  const future = await mintReadTime(pool, () => new Date(kernelAt.getTime() + 180_000));
  expect(await readActionGrantOperands(access, { ...input, time: future })).toBeNull();
  await pool.query('DELETE FROM access.principal_assignment WHERE route=$1 AND principal_id=$2 AND request_id=$3', [
    routeOf(principalId),
    principalId,
    requestId,
  ]);
  await expect(readActionGrantOperands(access, input)).rejects.toThrow();
  await pool.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
    routeOf(actorId),
    actorId,
  ]);
  expect(await readActionGrantOperands(access, input)).toBeNull();
}, 60_000);
