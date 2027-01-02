import { afterAll, beforeAll, expect, test } from 'bun:test';
import { discoverErasurePage, ERASURE_DISCOVERY_ROLES } from '../../src/access/erasure-progress.ts';
import { nativeErasureTable } from '../../src/access/erasure-native-stores.ts';
import { LifecycleDeniedError } from '../../src/access/lifecycle-20261025094010-command.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { capture, checkGrowth, costOf, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';

let db: GrowthDatabase;
let pathPool: GrowthDatabase['pool'];
const at = '2026-10-01T00:00:00Z';
const later = '2026-10-01T00:01:00Z';
const digest = 'a'.repeat(64);
const valid = '[2026-01-01,2026-01-02)';
beforeAll(async () => {
  db = await openGrowthDatabase();
  // Isolate path eligibility on tiny, constrained fixtures from the
  // independently measured unhinted plans at realistic cardinalities.
  pathPool = db.openPool({ options: '-c enable_seqscan=off' });
});
afterAll(async () => {
  await db?.close();
});

async function insert(table: string, values: Record<string, unknown>) {
  const columns = Object.keys(values);
  return (
    await db.admin.query(
      `INSERT INTO ${nativeErasureTable(table)} (${columns.map((c) => `"${c}"`).join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
      Object.values(values),
    )
  ).rows[0]!;
}
async function account(id = newId(64)) {
  await insert('account', {
    route: routeOf(id),
    account_id: id,
    kind: 'actor',
    state: 'deleted',
    authn_fenced: true,
    transaction_id: id,
  });
  return id;
}
async function obligation(id = newId(64)) {
  await account(id);
  await insert('erasure', { route: routeOf(id), account_id: id, version: 1, at });
  return id;
}
const discover = (accountId: string, store: string, role: string, page = 0) =>
  discoverErasurePage(db.pool, { accountId, store, role, page });

/** Native fixtures keep all constraints and immutability guards enabled. */
async function residue(table: string, role: string, id: string, routing: string) {
  const route = routing === 'owner' ? routeOf(id)! : routing === 'zero' ? 0 : 1;
  const nativeId = newId(route);
  if (table === 'application_record') {
    await insert(table, {
      route,
      account_id: id,
      app: 'launcher',
      kind: 'record',
      record_id: nativeId,
      revision: 1,
      change_no: 1,
      value: {},
      bytes: 2,
      deletion_id: crypto.randomUUID(),
    });
    return;
  }
  if (table === 'trash_item') {
    await insert(table, {
      route,
      owner_id: id,
      kind: 'post',
      resource_id: nativeId,
      deleted_at: at,
      restore_until: later,
      deletion_id: crypto.randomUUID(),
    });
    return;
  }
  if (table === 'trash_recovery') {
    await insert(table, {
      route,
      owner_id: nativeId,
      actor_id: newId(16),
      ticket: crypto.randomUUID(),
      kind: 'post',
      resource_id: nativeId,
      deletion_id: crypto.randomUUID(),
      reason: 'Requested',
      recorded_at: at,
      [role]: id,
    });
    return;
  }
  if (table === 'agent_claim') {
    await insert(table, {
      route: 0,
      account_id: id,
      subject_id: nativeId,
      claim_id: newId(0),
      origin: 'reviewed',
      relationship: 'pen_name',
      visibility: 'private',
      transaction_id: newId(0),
    });
    return;
  }
  if (table === 'external_identity') {
    await insert(table, { route: 0, account_id: id, provider: 'telegram', version: newId(0) });
    return;
  }
  if (table === 'opening_standing') {
    await insert(table, {
      route,
      account_id: id,
      id: nativeId,
      subject_id: newId(64),
      region_key: 'shanghai, cn',
      version_key: 'IMAX',
      preferences: '{}',
    });
    return;
  }
  if (table.startsWith('opening_')) {
    const owner = role === 'account_id' ? newId(64) : id;
    const participant = role === 'account_id' ? id : newId(64);
    await insert('opening_venue', {
      route,
      id: nativeId,
      owner_id: owner,
      listed: true,
      definition: '{}',
      ...(table === 'opening_venue' ? { evaluate_at: Date.parse(at) } : {}),
    });
    if (table === 'opening_venue') return;
    const common = { route, venue_id: nativeId, host_id: owner, account_id: participant };
    if (table === 'opening_notice') {
      for (const [slot, kind] of [
        ['participant', 'poll'],
        ['booking', 'booked'],
      ] as const) {
        await insert(table, {
          ...common,
          slot,
          kind,
          round_id: newId(route),
          notice_id: newId(route),
          created_at: Date.parse(at),
        });
      }
      if (role === 'host_id')
        await insert(table, {
          ...common,
          account_id: owner,
          slot: 'host',
          kind: 'ready',
          round_id: newId(route),
          notice_id: newId(route),
          created_at: Date.parse(at),
        });
      return;
    }
    if (table === 'opening_retained_intent')
      await insert(table, { ...common, intent_id: crypto.randomUUID(), request: {} });
    else if (table === 'opening_intent') await insert(table, common);
    else {
      await db.admin.query(
        "INSERT INTO openings.attempt (venue_id, round_id, status, snapshot, slot) VALUES ($1,$1,'booked','{}','[1,2)')",
        [nativeId],
      );
      if (table === 'opening_activation') {
        await insert(table, {
          route,
          venue_id: nativeId,
          round_id: nativeId,
          host_id: owner,
          resource: 'room',
          slot: '[1,2)',
        });
      } else
        await insert(table, {
          ...common,
          round_id: nativeId,
          activity_id: nativeId,
          seats: 1,
          unit_price: 100,
          slot: '[1,2)',
        });
    }
    return;
  }
  if (table === 'account_discovery_intent') {
    // Account insertion already populated the maintained intent.
    return;
  }
  if (table === 'launcher_report') {
    await db.admin.query(
      `INSERT INTO launcher.package(id,kind,publisher,title,title_key,summary,live_count)
       VALUES ($1,'overlay-panel','test','Title','title','Summary',1)`,
      [nativeId],
    );
    await db.admin.query(
      `INSERT INTO launcher.release(package_id,id,version,compatibility,requirements,published_at,artifact_url,artifact_size,artifact_sha256)
       VALUES ($1,$1,'1.0.0','{"kind":"overlay-panel"}','{}',$2,'artifact',1,$3)`,
      [nativeId, at, digest],
    );
  }
  if (table === 'live_copy_inventory' || table === 'live_copy_business_inventory') {
    await db.admin.query(
      'UPDATE access.live_copy_bootstrap SET covered=true,sales_covered=true,work_covered=true,receipts_covered=true WHERE partition_no=0',
    );
  }
  // The deferred native command checks require a real accepted receipt.
  // Exercise the negative index probe here and the positive keys alongside
  // the original verification, recovery and reversal commands.
  if (table.startsWith('agent_identity_')) return;
  if (table === 'organization_member') {
    // A thousand rows for a single competing actor make its inverse
    // unselective. Give the two orientations distinct, occupied keys.
    await db.admin.query(
      `INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id)
       SELECT $1,org,member,'member',tstzrange('2026-01-01','2026-01-02','[)'),org
       FROM unnest($2::uuid[],$3::uuid[]) AS other(org,member)`,
      [route, Array.from({ length: 1024 }, () => newId(route)), Array.from({ length: 1024 }, () => newId(64))],
    );
  }
  if (role === 'organization_id' && table === 'lifecycle_membership_slot') {
    await db.admin.query(
      `INSERT INTO access.lifecycle_membership_slot(route, organization_id, member_account_id, reservation_id, terminal, transaction_id)
       SELECT $1,org,$2,org,true,org FROM unnest($3::uuid[]) org`,
      [route, newId(2), Array.from({ length: 512 }, () => newId(route))],
    );
  }
  if (table === 'private_file_identity' || table === 'private_file' || table === 'private_file_chunk') {
    const key = { route, account_id: id, snapshot_id: nativeId };
    await insert('private_file_identity', { ...key, generation: 1 });
    if (table !== 'private_file_identity')
      await insert('private_file', {
        ...key,
        generation: 1,
        profile_id: 'profile',
        kind: 'vn-save',
        size_bytes: 1,
        sha256: digest,
        created_at: at,
        state: 'complete',
        next_chunk: 1,
      });
    if (table === 'private_file_chunk') {
      await db.admin.query(
        `INSERT INTO content.file_object(id,route,owner_id,sha256,size_bytes,state)
         VALUES ($1,$2,$3,$4,1,'held')`,
        [nativeId, route, id, digest],
      );
      await insert(table, { ...key, chunk_index: 0, sha256: digest, object_id: nativeId });
    }
    return;
  }
  const base = { route, transaction_id: newId(route) };
  const common = { account_id: nativeId };
  const receipt = { account_id: nativeId, receipt_id: newId(route) };
  const relation = { organization_id: nativeId, member_account_id: newId(2), reservation_id: newId(route) };
  const fixtures: Record<string, Record<string, unknown>> = {
    live_copy_inventory: { item: 'source', source_domain: newId(0), transition_id: nativeId },
    live_copy_business_inventory: { kind: 'commerce-receipt', locator: JSON.stringify({ id: nativeId }) },
    launcher_publisher: { namespace: nativeId, publisher: 'test', public_key: 'test' },
    launcher_report: { id: nativeId, package_id: nativeId, release_id: nativeId, reason: 'test', created_at: at },
    launcher_submission: { package_id: nativeId, digest, submitted_at: at },
    footprint_entry: {
      id: nativeId,
      target_id: newId(0),
      measurement: 'reported',
      duration_seconds: 30,
      recorded_at: at,
    },
    footprint_provider_total: {
      id: nativeId,
      target_id: newId(0),
      provider: 'steam',
      source_account: 'test',
      external_title: 'title',
      window: 'lifetime',
      observed_at: at,
      duration_seconds: 30,
    },
    account_discovery_claim_cursor: { claim_partition: 0, revision: 1 },
    account_discovery_claim_intent: { revision: 1 },
    realm_erasure_succession: {
      resource_id: nativeId,
      account_id: newId(64),
      source_route: 64,
      source_version: 1,
      source_at: at,
    },
    write_rate_counter: { identity_digest: digest, family: 'test', count: 1, expires_at: later },
    write_rate_chunk: { identity_digest: digest, operation_id: nativeId, chunk_index: 0, expires_at: later },
    erasure_continuation_role: { artifact: 'entry', row_id: nativeId },
    account: { ...common, kind: 'actor', state: 'active' },
    account_preferences: { ...common, spoiler_level: 0, suitability: 'show', version: 1 },
    agent_page: { subject_id: nativeId, account_id: newId(2), verification_receipt_id: newId(route) },
    agent_verification_request: {
      route: 0,
      request_id: newId(0),
      account_id: newId(2),
      account_kind: 'actor',
      requested_by: newId(2),
      catalogue_subject_id: newId(0),
      relationship: 'self',
      visibility: 'public',
      statement: 'Private evidence',
      state: 'approved',
      decision_receipt_id: newId(0),
      decided_by: newId(2),
    },
    committed_continuation: {
      ...common,
      continuation_id: newId(route),
      operation_key: 'erasure-test',
      operation_digest: digest,
      command_key_prefix: `wf:${digest}`,
      barrier_receipt_id: newId(route),
      barrier_transaction_id: newId(route),
      minimum_authn_epoch: 1,
      prior_operator_account_id: newId(2),
      prior_reservation_id: newId(route),
      allowlist: JSON.stringify([{ step: 'release', target: id, key: 'release', digest }]),
      digest,
      created_at: at,
      committed_expires_at: later,
      expires_at: later,
    },
    credential_floor_receipt: {
      ...common,
      opening_receipt_id: newId(route),
      receipt_id: newId(route),
      operation_key: 'credential-test',
      effect_reference: 'private',
      effect_digest: digest,
      purpose: 'set-password',
      previous_floor: 1,
      minimum_authn_epoch: 2,
      fenced: true,
    },
    erasure_acknowledgement: { account_id: id, participant: 'access', outcome: 'erased', route: routeOf(id) },
    governance_bootstrap: { route: 0, resource_id: '00000000-0000-8000-8000-000000000000', account_id: id },
    governance_reach: { resource_id: nativeId, actor_account_id: newId(2), action: 'access:grant' },
    handle_claim: { route: 2, normalized_handle: 'discovery3050', account_id: id, state: 'active' },
    lifecycle_coordination: {
      ...common,
      related_account_id: newId(2),
      reservation_id: newId(route),
      purpose: 'membership',
    },
    lifecycle_fence_receipt: { ...receipt, minimum_authn_epoch: 2, kind: 'fence', prior_operator_account_id: newId(2) },
    lifecycle_handle_effect: {
      account_id: id,
      normalized_handle: 'old-handle',
      reservation_id: newId(route),
      operation_id: 'old-operation',
      effect: 'reserved',
    },
    lifecycle_handle_operation: {
      ...common,
      operation_id: 'old-operation',
      handle: 'old-handle',
      reservation_id: newId(route),
      state: 'completed',
    },
    lifecycle_membership_slot: { ...relation, terminal: true },
    lifecycle_registration_expiry: { ...common, reservation_id: newId(route), handle: 'old-handle' },
    membership_inverse: { ...common, kind: 'organization', group_id: newId(2), reservation_id: newId(route) },
    membership_inverse_terminal: {
      ...common,
      kind: 'organization',
      group_id: newId(2),
      reservation_id: newId(route),
      reservation_transaction_id: newId(route),
      proof_transaction_id: newId(route),
    },
    operator_opening_receipt: {
      operator_account_id: nativeId,
      receipt_id: newId(route),
      subject_account_id: newId(2),
      acting_human_id: newId(2),
      purpose: 'session',
      action: 'account:update',
      client_id: 'test',
      scopes: [],
      human_authn_epoch: 1,
      human_epoch_floor: 1,
      operator_epoch_floor: 1,
      subject_epoch_floor: 1,
      relation_version: 1,
      reservation_id: newId(route),
      created_at: at,
      expires_at: later,
    },
    operator_relation_slot: {
      subject_account_id: nativeId,
      operator_account_id: newId(2),
      reservation_id: newId(route),
      terminal: true,
    },
    organization_close: {
      organization_id: nativeId,
      receipt_id: newId(route),
      handle_key: 'close',
    },
    organization_member: { organization_id: nativeId, member_account_id: newId(2), role: 'member', valid },
    principal_assignment: {
      principal_id: nativeId,
      request_id: newId(route),
      assigned_actor_id: newId(2),
      creator_principal_id: nativeId,
      valid,
    },
    rating_counter_controller: { ...common, controller_id: newId(2), effective_at: at },
    resource_denial: { resource_id: nativeId, subject_id: newId(2), action: 'account:read', reason: 'resource', valid },
    resource_grant: { resource_id: nativeId, subject_id: newId(2), action: 'account:read', valid },
    resource_role_grant: { resource_id: nativeId, subject_id: newId(2), grant_role: 'reader', valid },
    resource_initialization: {
      resource_id: nativeId,
      resource_type: 'account',
      creator_id: newId(2),
      initialized_at: at,
    },
    standing_parent_installation: { resource_id: nativeId, actions: ['account:read'] },
    workflow_approval: {
      approval_id: newId(route),
      actor_id: nativeId,
      client_id: 'test',
      scopes: [],
      authn_epoch: 1,
      operation_key: 'approval',
      operation: '{}',
      digest,
      created_at: at,
      expires_at: later,
      jwt_expires_at: later,
    },
  };
  if ((table === 'account' || table === 'erasure') && role === 'account_id') return;
  const row: Record<string, unknown> = { ...base, ...fixtures[table], [role]: id };
  if (role.startsWith('erasure_')) {
    delete row[role];
    if (role === 'erasure_principal_id') row.requested_by = `urn:rezics:request:${id}:${newId(2)}`;
    else
      row.operation = JSON.stringify(
        role === 'erasure_subject_id'
          ? { kind: 'delete', accountId: id }
          : role === 'erasure_member_id'
            ? { kind: 'membership', memberAccountId: id }
            : role === 'erasure_operator_id'
              ? { kind: 'opening', operatorAccountId: id }
              : {
                  kind: 'transfer',
                  previous:
                    role === 'erasure_previous_subject_id' ? { subjectAccountId: id } : { operatorAccountId: id },
                },
      );
  }
  if (table === 'principal_assignment' && role !== 'assigned_actor_id') {
    row.principal_id = id;
    row.creator_principal_id = id;
  }
  if (table === 'lifecycle_fence_receipt' && role === 'operator_account_id') {
    row.operator_reservation_id = newId(route);
    row.operator_continuation_id = newId(route);
  }
  if (table === 'committed_continuation' && row.account_id !== id) await account(row.account_id as string);
  // Some native tables have no transaction column.
  for (const name of [
    'footprint_entry',
    'footprint_provider_total',
    'launcher_report',
    'launcher_submission',
    'launcher_publisher',
    'account_discovery_claim_cursor',
    'account_discovery_claim_intent',
    'realm_erasure_succession',
    'write_rate_counter',
    'write_rate_chunk',
    'erasure_continuation_role',
    'live_copy_inventory',
    'live_copy_business_inventory',
    'account_preferences',
    'agent_page',
    'rating_counter_controller',
    'resource_initialization',
    'organization_close',
    'erasure_acknowledgement',
    'committed_continuation',
  ])
    if (table === name) delete (row as Record<string, unknown>).transaction_id;
  await insert(table, row);
}

// Independent inventory assertion prevents a missing descriptor from silently dropping a role's test.
const inventory: Record<string, string> = {
  live_copy_inventory: 'account_id',
  live_copy_business_inventory: 'account_id',
  trash_item: 'owner_id',
  trash_recovery: 'owner_id,actor_id',
  application_record: 'account_id',
  footprint_entry: 'account_id',
  footprint_provider_total: 'account_id',
  launcher_report: 'reporter',
  launcher_submission: 'account_id',
  launcher_publisher: 'account_id',
  opening_venue: 'owner_id',
  opening_standing: 'account_id',
  opening_activation: 'host_id',
  opening_intent: 'account_id,host_id',
  opening_retained_intent: 'account_id,host_id',
  opening_seat: 'account_id,host_id',
  opening_notice: 'account_id,host_id',
  account_discovery_intent: 'account_id',
  account_discovery_claim_intent: 'account_id',
  account_discovery_claim_cursor: 'account_id',
  agent_identity_intent: 'account_id,requested_by,decided_by',
  agent_identity_recovery: 'account_id,requested_by,decided_by',
  realm_erasure_succession: 'account_id,best_account_id,cursor_subject_id',
  write_rate_counter: 'account_id',
  write_rate_chunk: 'account_id',
  erasure_continuation_role: 'account_id',
  agent_identity_technical_source: 'account_id',
  agent_identity_technical_role: 'account_id,role_account_id',
  agent_identity_reversal_settlement: 'account_id',
  account: 'account_id,operator_account_id,controller_id',
  account_preferences: 'account_id',
  private_file_identity: 'account_id',
  private_file: 'account_id',
  private_file_chunk: 'account_id',
  agent_page: 'account_id',
  agent_verification_request: 'account_id,requested_by,decided_by',
  agent_claim: 'account_id',
  external_identity: 'account_id',
  committed_continuation: 'account_id,prior_operator_account_id',
  credential_floor_receipt: 'account_id',
  erasure: 'account_id',
  erasure_acknowledgement: 'account_id',
  governance_bootstrap: 'account_id',
  governance_reach: 'actor_account_id,resource_id',
  handle_claim: 'account_id',
  lifecycle_coordination: 'account_id,related_account_id',
  lifecycle_fence_receipt: 'account_id,prior_operator_account_id,operator_account_id',
  lifecycle_handle_effect: 'account_id',
  lifecycle_handle_operation: 'account_id',
  lifecycle_membership_slot: 'organization_id,member_account_id',
  lifecycle_registration_expiry: 'account_id',
  membership_inverse: 'account_id,group_id',
  membership_inverse_terminal: 'account_id,group_id',
  operator_opening_receipt: 'operator_account_id,subject_account_id,acting_human_id,erasure_principal_id',
  operator_relation_slot: 'subject_account_id,operator_account_id',
  organization_close: 'organization_id',
  organization_member: 'organization_id,member_account_id',
  principal_assignment: 'principal_id,creator_principal_id,assigned_actor_id',
  rating_counter_controller: 'account_id,controller_id',
  resource_denial: 'resource_id,subject_id',
  resource_grant: 'resource_id,subject_id',
  resource_initialization: 'resource_id,creator_id',
  resource_role_grant: 'resource_id,subject_id',
  standing_parent_installation: 'resource_id',
  workflow_approval:
    'actor_id,erasure_subject_id,erasure_operator_id,erasure_member_id,erasure_previous_operator_id,erasure_previous_subject_id,erasure_principal_id',
};
test('every scalar role in the adopted Access inventory is covered', () => {
  expect(ERASURE_DISCOVERY_ROLES.map(([store, role]) => `${store}.${role}`).sort()).toEqual(
    Object.entries(inventory)
      .flatMap(([store, roles]) => roles.split(',').map((role) => `${store}.${role}`))
      .sort(),
  );
});

function nodes(value: unknown): Record<string, unknown>[] {
  if (!value || typeof value !== 'object') return [];
  return [value as Record<string, unknown>, ...Object.values(value).flatMap(nodes)];
}
for (const [store, role, routing] of ERASURE_DISCOVERY_ROLES) {
  const ownedReceipt = store.startsWith('agent_identity_');
  const claim = ownedReceipt
    ? 'indexed discovery of an absent native receipt'
    : 'indexed native discovery preserves the row and all payload';
  test(`${store}.${role}: ${claim}`, async () => {
    // Install the retained handle before deletion raises its permanent barrier.
    const id = store === 'handle_claim' ? newId(64) : await obligation();
    await residue(store, role, id, routing);
    if (store === 'handle_claim') await obligation(id);
    if (store === 'private_file_identity' || store === 'private_file' || store === 'private_file_chunk') {
      const neighbors = Array.from({ length: 512 }, () => newId(routeOf(id)!));
      await db.admin.query('INSERT INTO access.private_file_identity SELECT $1,n,n,1 FROM unnest($2::uuid[]) n', [
        routeOf(id),
        neighbors,
      ]);
      if (store !== 'private_file_identity')
        await db.admin.query(
          `INSERT INTO access.private_file(route,account_id,snapshot_id,profile_id,kind,size_bytes,sha256,created_at,saved_at,source_device,state,generation)
           SELECT $1,n,n,'vn','vn-save',1,$3,now(),now(),repeat('a',12),'uploading',1 FROM unnest($2::uuid[]) n`,
          [routeOf(id), neighbors, digest],
        );
      if (store === 'private_file_chunk')
        await db.admin.query(
          `WITH objects AS (
          INSERT INTO content.file_object(id,route,owner_id,sha256,size_bytes,state)
          SELECT n,$1,n,$3,1,'held' FROM unnest($2::uuid[]) n RETURNING route,id,sha256
        ) INSERT INTO access.private_file_chunk SELECT route,id,id,0,sha256,id FROM objects`,
          [routeOf(id), neighbors, digest],
        );
    }
    if (store === 'resource_initialization') {
      // Populate the same route so a point lookup can be distinguished from a table scan.
      const route = routing === 'owner' ? routeOf(id)! : 1;
      await db.admin.query(
        `INSERT INTO access.resource_initialization (route,resource_id,resource_type,creator_id,initialized_at)
         SELECT $1,neighbor,'account',neighbor,$2 FROM unnest($3::uuid[]) neighbor`,
        [route, at, Array.from({ length: 512 }, () => newId(route))],
      );
    }
    const table = nativeErasureTable(store);
    const snapshot = async () =>
      (await db.admin.query(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${role}=$1 ORDER BY to_jsonb(t)`, [id]))
        .rows;
    const before = await snapshot();
    if (ownedReceipt) expect(before).toHaveLength(0);
    else expect(before.length).toBeGreaterThan(0);
    await db.admin.query(`VACUUM (ANALYZE) ${table}`);
    const { value, capture: measured } = await capture(db, () =>
      discoverErasurePage(pathPool, { accountId: id, store, role, page: 0 }),
    );
    const low = routing === 'owner' ? routeOf(id)! : 0;
    const high = routing === 'partitions' ? 15 : low;
    const inPartition = before.filter(({ row }) => row.route >= low && row.route <= high);
    expect(value.keys.length).toBe(inPartition.length);
    if (ownedReceipt) expect(value.done).toBe(true);
    expect(value.partition).toBe(routing === 'owner' ? 4 : 0);
    expect(await snapshot()).toEqual(before);
    const scans = measured.plans
      .flatMap(nodes)
      .filter((node) => node['Relation Name'] === table.split('.')[1] && node['Schema'] === table.split('.')[0]);
    expect(scans.some((node) => String(node['Node Type']).includes('Index'))).toBe(true);
    expect(scans.some((node) => node['Node Type'] === 'Seq Scan')).toBe(false);
    const indexes = await db.admin.query(
      `SELECT i.relname AS name, a.attname AS first, b.attname AS second
      FROM pg_index x JOIN pg_class i ON i.oid=x.indexrelid
      JOIN pg_attribute a ON a.attrelid=x.indrelid AND a.attnum=x.indkey[0]
      JOIN pg_attribute b ON b.attrelid=x.indrelid AND b.attnum=x.indkey[1]
      WHERE x.indrelid=$1::regclass AND x.indisvalid AND x.indisready`,
      [table],
    );
    // For an inverse the suffix needs the role first. A single owner or
    // directory supplies both equalities and can use the native key in either order.
    const roleIndexes = indexes.rows
      .filter(
        ({ first, second }) =>
          (first === role && (second === 'route' || (store === 'launcher_submission' && second === 'package_id'))) ||
          (routing !== 'partitions' && first === 'route' && second === role),
      )
      .map((index) => index.name);
    expect(roleIndexes.length).toBeGreaterThan(0);
    // The WITHOUT OVERLAPS primary key is a multicolumn GiST. PostgreSQL
    // can navigate it by member and route even when organization is absent.
    // A filter applied after a route scan does not establish this proof.
    const keyedGiST = (node: Record<string, unknown>) =>
      store === 'organization_member' &&
      node['Index Name'] === 'organization_member_pkey' &&
      String(node['Index Cond']).includes(role) &&
      String(node['Index Cond']).includes('route');
    expect(
      scans.some((node) => roleIndexes.includes(node['Index Name']) || keyedGiST(node)),
      JSON.stringify({ roleIndexes, used: scans.map((s) => s['Index Name']) }),
    ).toBe(true);
    if (store.startsWith('live_copy_')) {
      expect(value.done).toBe(false);
      expect(
        (await db.admin.query('SELECT partition_no FROM access.live_copy_seal WHERE account_id=$1 AND sealed', [id]))
          .rows,
      ).toEqual([{ partition_no: 0 }]);
      expect(measured.statements.filter((sql) => sql.includes(`FROM ${table}`))).toHaveLength(1);
    } else expect(costOf(measured).statements).toBeLessThanOrEqual(8);
  });
}

async function history(id: string, route: number, count: number) {
  await db.admin.query(
    `INSERT INTO access.organization_member(route,organization_id,member_account_id,role,valid,transaction_id)
    SELECT $1,org,$2,'member',tstzrange('2026-01-01','2026-01-02','[)'),org FROM unnest($3::uuid[]) org`,
    [route, id, Array.from({ length: count }, () => newId(route))],
  );
}

test('a complete map skips all empty scalar suffixes and finds the native self-rating without advancing copy seals', async () => {
  const id = await obligation();
  const roles = ERASURE_DISCOVERY_ROLES.filter(
    ([store, , routing]) =>
      routing === 'partitions' && store !== 'live_copy_inventory' && store !== 'live_copy_business_inventory',
  );
  expect(roles.length).toBe(40);
  for (const [store, role] of roles) {
    const page = await discover(id, store, role);
    const self = store === 'rating_counter_controller' && role === 'controller_id';
    expect(page, `${store}.${role}`).toEqual({ page: 0, partition: 0, keys: [], done: !self });
    expect(await discover(id, store, role)).toEqual(page);
    if (self) {
      const owned = await discover(id, store, role, 1);
      expect(owned.partition).toBe(4);
      expect(owned.keys).toHaveLength(1);
      expect(owned.done).toBe(true);
    }
  }
  expect((await db.admin.query('SELECT 1 FROM access.erasure_progress WHERE account_id=$1', [id])).rowCount).toBe(
    roles.length,
  );
  expect((await db.admin.query('SELECT 1 FROM access.live_copy_seal WHERE account_id=$1', [id])).rowCount).toBe(0);
});

test('a split map cannot certify an empty suffix and a replay cannot use a newer map to skip a home', async () => {
  const id = await obligation();
  await history(id, 65535, 1);
  const read = (page: number) => discover(id, 'organization_member', 'member_account_id', page);
  await db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=2");
  try {
    expect(await read(0)).toEqual({ page: 0, partition: 0, keys: [], done: false });
  } finally {
    await db.admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=2");
  }
  expect(await read(0)).toEqual({ page: 0, partition: 0, keys: [], done: false });
  expect(await read(1)).toEqual({ page: 1, partition: 1, keys: [], done: false });
  const tail = await read(2);
  expect(tail.partition).toBe(4095);
  expect(tail.keys).toHaveLength(1);
  expect(tail.done).toBe(true);
});

test('the hundredth key still permits a route lookahead without borrowing a key from another home', async () => {
  const id = await obligation();
  await history(id, 1, 100);
  await history(id, 65535, 1);
  const first = await discover(id, 'organization_member', 'member_account_id');
  expect(first.keys.map((key) => key[0])).toEqual(Array(100).fill('1'));
  expect(first.done).toBe(false);
  expect(await discover(id, 'organization_member', 'member_account_id')).toEqual(first);
  const last = await discover(id, 'organization_member', 'member_account_id', 1);
  expect(last.partition).toBe(4095);
  expect(last.keys.map((key) => key[0])).toEqual(['65535']);
  expect(last.done).toBe(true);
});

test('pages select 100 keys with one lookahead; store/role cursors cross partitions independently and find closed history absent from the inverse', async () => {
  const id = await obligation();
  await history(id, 1, 205);
  await history(id, 15, 1);
  await history(id, 16, 2);
  await history(id, 65535, 1);
  expect((await db.admin.query('SELECT 1 FROM access.membership_inverse WHERE account_id=$1', [id])).rowCount).toBe(0);
  // Size the competing plan before measuring the 101-entry range, including the suffix probe.
  await history(newId(64), 1, 10000);
  await db.admin.query('VACUUM (ANALYZE) access.organization_member');
  const results = [];
  for (let page = 0; page < 4; page++) {
    const { value, capture: measured } = await capture(db, () =>
      discover(id, 'organization_member', 'member_account_id', page),
    );
    const reads = costOf(measured).relations['access.organization_member'];
    expect(reads?.sequentialScans).toBe(0);
    expect(reads?.rows).toBeLessThanOrEqual(101);
    results.push(value);
  }
  expect(results.map((result) => [result.partition, result.keys.length])).toEqual([
    [0, 100],
    [0, 100],
    [0, 6],
    [1, 2],
  ]);
  expect(new Set(results.flatMap((result) => result.keys.map((key) => JSON.stringify(key)))).size).toBe(208);
  const independent = await discover(id, 'lifecycle_membership_slot', 'member_account_id');
  expect(independent.partition).toBe(0);
  const otherRole = await discover(id, 'organization_member', 'organization_id');
  expect(otherRole.partition).toBe(4);
  expect(otherRole.done).toBe(true);
  // No durable page for any of the 4093 intervening empty homes.
  const { value: last, capture: measured } = await capture(db, () =>
    discover(id, 'organization_member', 'member_account_id', 4),
  );
  expect(last.partition).toBe(4095);
  expect(last.done).toBe(true);
  expect(last.keys.map((key) => key[0])).toEqual(['65535']);
  // All sixteen routes in the final partition share one native range statement.
  expect(measured.statements.filter((sql) => sql.includes('FROM access.organization_member'))).toHaveLength(1);
});

test('the final routing partition completes once; replay is durable and stale or skipped pages cannot move progress', async () => {
  const id = await obligation();
  await history(id, 65535, 1);
  await insert('erasure_progress', {
    route: 64,
    account_id: id,
    store: 'organization_member',
    role: 'member_account_id',
    partition_no: 4095,
  });
  const result = await discover(id, 'organization_member', 'member_account_id');
  expect(result.partition).toBe(4095);
  expect(result.keys).toHaveLength(1);
  expect(result.done).toBe(true);
  expect(await discover(id, 'organization_member', 'member_account_id')).toEqual(result);
  await expect(discover(id, 'organization_member', 'member_account_id', 1)).rejects.toBeInstanceOf(
    LifecycleDeniedError,
  );
  const other = await obligation();
  await history(other, 65534, 1);
  await expect(discover(other, 'organization_member', 'member_account_id', 1)).rejects.toBeInstanceOf(
    LifecycleDeniedError,
  );
  expect((await discover(other, 'organization_member', 'member_account_id')).partition).toBe(0);
  expect((await discover(other, 'organization_member', 'member_account_id', 1)).partition).toBe(4095);
  await expect(discover(other, 'organization_member', 'member_account_id')).rejects.toBeInstanceOf(
    LifecycleDeniedError,
  );
});

test('a lost response replays the committed keys, and the next page neither repeats nor skips; pre-commit failure rolls back progress', async () => {
  const id = await obligation();
  await history(id, 1, 201);
  const first = await discover(id, 'organization_member', 'member_account_id');
  const restarted = db.openPool({ max: 1 });
  {
    const input = { accountId: id, store: 'organization_member', role: 'member_account_id', page: 0 };
    const replay = await capture(db, () => discoverErasurePage(restarted, input));
    expect(replay.value).toEqual(first);
    expect(replay.capture.statements.some((sql) => sql.includes('FROM access.erasure'))).toBe(true);
    expect(replay.capture.statements.some((sql) => sql.includes('FROM access.organization_member'))).toBe(false);
    const next = await discoverErasurePage(restarted, { ...input, page: 1 });
    const last = await discoverErasurePage(restarted, { ...input, page: 2 });
    expect(new Set([...first.keys, ...next.keys, ...last.keys].map((key) => JSON.stringify(key))).size).toBe(201);
  }
  const failId = await obligation();
  await history(failId, 1, 101);
  await db.admin.query(`CREATE FUNCTION public.reject_discovery() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.last_page >= 0 THEN RAISE EXCEPTION 'page commit failed'; END IF; RETURN NEW; END $$`);
  await db.admin.query(
    `CREATE TRIGGER reject_discovery BEFORE UPDATE ON access.erasure_progress FOR EACH ROW EXECUTE FUNCTION public.reject_discovery()`,
  );
  try {
    await expect(discover(failId, 'organization_member', 'member_account_id')).rejects.toThrow('page commit failed');
  } finally {
    await db.admin.query('DROP TRIGGER reject_discovery ON access.erasure_progress');
    await db.admin.query('DROP FUNCTION public.reject_discovery()');
  }
  expect((await db.admin.query('SELECT 1 FROM access.erasure_progress WHERE account_id=$1', [failId])).rowCount).toBe(
    0,
  );
  expect((await discover(failId, 'organization_member', 'member_account_id')).keys).toHaveLength(100);
});

test('missing and uncommitted obligations are refused before progress or native reads', async () => {
  for (const id of [newId(64), await account()]) {
    const { capture: measured } = await capture(db, async () => {
      await expect(discover(id, 'organization_member', 'member_account_id')).rejects.toBeInstanceOf(
        LifecycleDeniedError,
      );
    });
    const accesses = measured.statements.filter((sql) => /\b(?:FROM|INTO|UPDATE)\s+access\./i.test(sql));
    expect(accesses).toHaveLength(1);
    expect(accesses[0]).toContain('FROM access.erasure ');
    expect(costOf(measured).relations['access.erasure_progress']).toBeUndefined();
    expect(costOf(measured).relations['access.organization_member']).toBeUndefined();
  }
  const id = await account();
  const writer = await db.admin.connect();
  try {
    await writer.query('BEGIN');
    await writer.query('INSERT INTO access.erasure(route,account_id,version,at) VALUES(64,$1,1,$2)', [id, at]);
    await expect(discover(id, 'organization_member', 'member_account_id')).rejects.toBeInstanceOf(LifecycleDeniedError);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
  }
});

test('oversized pages and locators are refused atomically; no payload is fetched', async () => {
  for (const [length, count] of [
    [800, 100],
    [1100, 1],
  ]) {
    const id = await obligation();
    await db.admin.query(
      `INSERT INTO access.lifecycle_handle_operation(route,account_id,operation_id,handle,reservation_id,state,transaction_id)
      SELECT 64,$1,repeat('x',$2)||n,'old-handle',$1,'completed',$1 FROM generate_series(1,$3) n`,
      [id, length, count],
    );
    await expect(discover(id, 'lifecycle_handle_operation', 'account_id')).rejects.toThrow('byte bound');
    expect((await db.admin.query('SELECT 1 FROM access.erasure_progress WHERE account_id=$1', [id])).rowCount).toBe(0);
  }
  const id = await obligation();
  await insert('agent_page', { route: 1, subject_id: newId(1), account_id: id, verification_receipt_id: newId(1) });
  const { value, capture: measured } = await capture(db, () => discover(id, 'agent_page', 'account_id'));
  expect(Buffer.byteLength(JSON.stringify(value))).toBeLessThanOrEqual(65536);
  const native = measured.statements.find((sql) => sql.includes('FROM access.agent_page'))!;
  expect(native).not.toContain('verification_receipt_id');
});

test('identity sentinel grants are not mistaken for account roles; compact keys remain bounded for long permission vocabulary', async () => {
  const id = await obligation();
  const resourceId = newId(1);
  await insert('resource_grant', {
    route: 1,
    resource_id: resourceId,
    subject_id: id,
    action: `account:${'a'.repeat(2000)}`,
    valid,
    transaction_id: resourceId,
  });
  await insert('resource_grant', {
    route: 1,
    resource_id: resourceId,
    subject_id: '00000000-0000-0000-0000-000000000000',
    subject_kind: 'active_accounts',
    action: 'account:read',
    valid,
    transaction_id: resourceId,
  });
  const result = await discover(id, 'resource_grant', 'subject_id');
  expect(result.keys).toHaveLength(1);
  expect(Buffer.byteLength(JSON.stringify(result.keys[0]))).toBeLessThan(1024);
});

// Avoid measuring a transition from single-block progress/obligation tables to
// populated ones as though it were growth in the requested account's work.
async function unrelatedAccounts(count: number) {
  const ids = Array.from({ length: count }, () => newId(64));
  await db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id) SELECT 64,id,'actor','deleted',id FROM unnest($1::uuid[]) id`,
    [ids],
  );
  await db.admin.query(
    `INSERT INTO access.erasure(route,account_id,version,at) SELECT 64,id,1,$2 FROM unnest($1::uuid[]) id`,
    [ids, at],
  );
  await db.admin.query(
    `INSERT INTO access.erasure_progress(route,account_id,store,role,partition_no) SELECT 64,id,'organization_member','member_account_id',0 FROM unnest($1::uuid[]) id`,
    [ids],
  );
}
for (const path of ['page', 'deep', 'empty', 'denied', 'retry']) {
  test(`growth: ${path} holds native statements, examined rows and selected keys fixed at 1/100/10000 unrelated rows and history`, async () => {
    const id = await obligation();
    const deniedId = newId(64);
    if (path === 'page') await unrelatedAccounts(1024);
    await history(id, 1, 202);
    const initial = await discover(id, 'organization_member', 'member_account_id');
    const saved = (await db.admin.query('SELECT * FROM access.erasure_progress WHERE account_id=$1', [id])).rows[0]!;
    let selected: string | undefined;
    const report = await checkGrowth(db, {
      name: `Access erasure discovery ${path}`,
      // The harness caps its scale parameter at 4096; square it to seed the contracted populations.
      scales: [1, 10, 100],
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      indexProbes: 5,
      async grow(_database, scale, previous) {
        const added = scale * scale - previous * previous;
        await history(newId(64), 1, added);
        await unrelatedAccounts(added);
      },
      async operation() {
        // Reset only this fixture's checkpoint through the uninstrumented admin connection.
        await db.admin.query(
          `UPDATE access.erasure_progress SET partition_no=$2,cursor=$3,state='discovering',last_page=$4,result=$5 WHERE account_id=$1`,
          [
            id,
            path === 'empty' ? 2 : 0,
            path === 'deep' ? saved.cursor : null,
            path === 'retry' ? 0 : -1,
            path === 'retry' ? JSON.stringify(initial) : null,
          ],
        );
        if (path === 'denied') {
          await expect(discover(deniedId, 'organization_member', 'member_account_id')).rejects.toBeInstanceOf(
            LifecycleDeniedError,
          );
          return;
        }
        const result = await discover(id, 'organization_member', 'member_account_id');
        const keys = JSON.stringify(result.keys);
        selected ??= keys;
        expect(keys).toBe(selected);
      },
    });
    expect(report.samples.map(({ scale }) => scale * scale)).toEqual([1, 100, 10000]);
    expect(new Set(report.samples.map(({ cost }) => cost.statements)).size).toBe(1);
    expect(new Set(report.samples.map(({ cost }) => cost.rows)).size).toBe(1);
    for (const { cost } of report.samples) {
      expect(cost.relations['access.organization_member']?.rows ?? 0).toBeLessThanOrEqual(101);
      expect(cost.relations['access.organization_member']?.sequentialScans ?? 0).toBe(0);
      expect(cost.statements).toBeLessThanOrEqual(8 + 4 * 100);
    }
  }, 180000);
}
