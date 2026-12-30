import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { newId, routeOf } from '../../src/route/route.ts';
import { createWorkspace } from '../../src/library/workspace.ts';
import copiedRoles from '../../src/library/erasure-remote-probe.sql';
import purgeRoles from '../../src/library/erasure-workspace-roles.sql';
import issue from '../../src/library/workspace-issue.sql';
import { workspaceChunkSize, type WorkspaceItem } from '../../src/library/workspace-contract.ts';

if (!process.env.DATABASE_URL) throw new Error('Use a migrated Kernel test database.');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());
const actor = (accountId: string) => ({
  accountId,
  deadline: Date.now() + 5000,
  delegated: false,
  readPurchases: false,
});
async function createTeam() {
  const ownerId = newId(0x6d10),
    admin = newId(0x6d20),
    artist = newId(0x6d30),
    second = newId(0x6d40);
  for (const id of [ownerId, admin, artist, second]) {
    await pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,$3,'active',$2)",
      [routeOf(id), id, id === ownerId ? 'organization' : 'actor'],
    );
  }
  async function join(memberId: string) {
    await pool.query(
      `INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id)
   VALUES($1,$2,$3,$4,tstzrange(clock_timestamp(),NULL,'[)'),$5)`,
      [routeOf(ownerId), ownerId, memberId, memberId === admin ? 'owner' : 'member', crypto.randomUUID()],
    );
  }
  for (const id of [admin, artist, second]) await join(id);
  const leave = (memberId: string) =>
    pool.query(
      `UPDATE access.organization_member SET valid=tstzrange(lower(valid),clock_timestamp(),'[)')
   WHERE route=$1 AND organization_id=$2 AND member_account_id=$3 AND upper_inf(valid)`,
      [routeOf(ownerId), ownerId, memberId],
    );
  const workspace = createWorkspace(pool, 'b');
  const item: WorkspaceItem = {
    title: 'Embers',
    kind: 'vfx',
    version: '2.0',
    projects: ['Main', 'Preproduction'],
    tags: ['particle'],
    notes: 'procurement',
    terms: 'Internal use',
    source: 'internal',
    files: [],
  };
  return { workspace, item, admin, artist, second, join, leave, ownerId, entryId: crypto.randomUUID() };
}

test('a seat is limited to one member interval and project, even across concurrent assignments and re-entry', async () => {
  const { workspace, item, admin, artist, second, join, leave, ownerId, entryId } = await createTeam();
  const id = { ownerId, entryId };
  const create = { op: 'add' as const, ...id, item, seatLimit: 1 };
  const receipt = await workspace.commit(actor(admin), 'open', create);
  expect(await workspace.commit(actor(admin), 'open', create)).toEqual(receipt);
  await expect(workspace.commit(actor(admin), 'open', { ...create, seatLimit: 2 })).rejects.toMatchObject({
    code: 'idempotency_conflict',
  });
  const seat = { op: 'assign' as const, ...id, revision: 1, project: 'Main', expiresAt: null };
  const outcomes = await Promise.allSettled(
    [artist, second].map((memberId) => workspace.commit(actor(admin), memberId, { ...seat, memberId })),
  );
  expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const [current, other] =
    outcomes[0]?.status === 'fulfilled' ? ([artist, second] as const) : ([second, artist] as const);
  const first = (await workspace.page(actor(current), id)).items[0]!;
  expect(first.item).toMatchObject({ notes: '', projects: ['Main'] });
  expect(first.assigned).toEqual([]);
  expect((await workspace.page(actor(other), id)).items).toEqual([]);
  await expect(workspace.commit(actor(admin), 'over', { ...seat, revision: 2, memberId: other })).rejects.toMatchObject(
    { code: 'conflict' },
  );
  await workspace.commit(actor(admin), 'curator', { op: 'curator', ownerId, memberId: current, allow: true });
  expect((await workspace.page(actor(current), id)).role).toBe('curator');
  await leave(current);
  await expect(workspace.page(actor(current), id)).rejects.toMatchObject({ code: 'forbidden' });
  await join(current);
  expect(await workspace.page(actor(current), id)).toMatchObject({ role: 'member', items: [] });
  expect((await workspace.page(actor(admin), id)).items[0]!.assigned).toHaveLength(0);
  await workspace.commit(actor(admin), 'new-editor', { op: 'curator', ownerId, memberId: other, allow: true });
  expect((await workspace.page(actor(admin), id)).curators).toEqual([other]);
  const retained = await pool.query('SELECT member_id FROM library.test_workspace_curator WHERE owner_id=$1', [
    ownerId,
  ]);
  expect(retained.rows).toEqual([{ member_id: other }]);
  await workspace.commit(actor(admin), 'replace', { ...seat, revision: 2, memberId: other });
  await expect(
    workspace.commit({ ...actor(admin), delegated: true }, 'remove', { op: 'remove', ...id, revision: 3 }),
  ).rejects.toMatchObject({ code: 'forbidden' });
  await workspace.commit(actor(admin), 'remove', { op: 'remove', ...id, revision: 3 });
  await expect(workspace.commit(actor(admin), 'recycle', create)).rejects.toMatchObject({ code: 'conflict' });
});

test('incomplete and corrupt uploads remain private, and revocation stops an in-progress delivery', async () => {
  const { admin, artist, item, ownerId, entryId, workspace } = await createTeam();
  const id = { ownerId, entryId };
  const body = Buffer.alloc(workspaceChunkSize + 1, 65);
  const sha256 = createHash('sha256').update(body).digest('hex');
  item.files = [{ name: 'study.txt', size: body.length, sha256 }];
  await workspace.commit(actor(admin), 'create', { op: 'add', ...id, item, seatLimit: 1 });
  const first = {
    ...id,
    revision: 1,
    sha256,
    offset: 0,
    data: body.subarray(0, workspaceChunkSize).toString('base64'),
  };
  await workspace.upload(actor(admin), first);
  expect(await workspace.upload(actor(admin), first)).toEqual({ received: workspaceChunkSize });
  await workspace.commit(actor(admin), 'seat', {
    op: 'assign',
    ...id,
    revision: 1,
    project: 'Main',
    memberId: artist,
    expiresAt: null,
  });
  const read = { ...id, revision: 2, sha256, offset: 0, project: 'Main' };
  await expect(workspace.file(actor(artist), read)).rejects.toMatchObject({ code: 'not_found' });
  const last = { ...id, revision: 2, sha256, offset: workspaceChunkSize };
  await expect(workspace.upload(actor(admin), { ...last, data: 'Qg==' })).rejects.toMatchObject({ code: 'conflict' });
  await workspace.upload(actor(admin), { ...last, data: 'QQ==' });
  await expect(workspace.file(actor(artist), { ...read, project: 'Preproduction' })).rejects.toMatchObject({
    code: 'not_found',
  });
  expect((await workspace.file(actor(artist), read)).data).toBe(first.data);
  await workspace.commit(actor(admin), 'stop', { op: 'revoke', ...id, revision: 2, memberId: artist });
  await expect(workspace.file(actor(artist), { ...read, offset: workspaceChunkSize })).rejects.toMatchObject({
    code: 'not_found',
  });
});

test('copied role disposal preserves the team record and its issued identity after the creator leaves', async () => {
  const { workspace, admin, artist, second, ownerId, entryId, item } = await createTeam();
  const id = { ownerId, entryId };
  await workspace.commit(actor(admin), 'add', { op: 'add', ...id, item, seatLimit: 2 });
  await workspace.commit(actor(admin), 'curator', { op: 'curator', ownerId, memberId: artist, allow: true });
  for (const [index, memberId] of [artist, second].entries()) {
    await workspace.commit(actor(admin), memberId, {
      op: 'assign', ...id, revision: 1 + index, project: 'Main', expiresAt: null, memberId,
    });
  }
  // This exercises the native page with actual writer rows. Account acknowledgement
  // and its original tombstone are exercised through Auth by the participant fixture.
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    for (const accountId of [artist, admin]) {
      const args = { route: routeOf(accountId)!, account_id: accountId };
      await tx.query("UPDATE access.account SET state='deleted',authn_fenced=true WHERE route=$1 AND account_id=$2", [
        args.route, accountId,
      ]);
      const observed = (await copiedRoles.run(tx, args)).map((row) => row.store);
      expect(observed).toContain(accountId === artist ? 'workspace_seat' : 'workspace_record');
      expect(observed).toContain(accountId === artist ? 'workspace_curator' : 'workspace_action');
      expect((await purgeRoles.run(tx, args)).length).toBeGreaterThan(0);
      expect(await purgeRoles.run(tx, args)).toEqual([]);
      expect(await copiedRoles.run(tx, args)).toEqual([]);
    }
    const records = await tx.query(
      "SELECT created_by,item->>'title' AS title FROM library.test_workspace_record WHERE owner_id=$1 AND entry_id=$2",
      [ownerId, entryId],
    );
    expect(records.rows).toEqual([{ created_by: null, title: item.title }]);
    expect((await tx.query(
      'SELECT member_id FROM library.test_workspace_seat WHERE owner_id=$1 AND entry_id=$2',
      [ownerId, entryId],
    )).rows).toEqual([{ member_id: second }]);
    expect(await issue.run(tx, { owner_id: ownerId, entry_id: entryId })).toBeNull();
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
  }
});
