import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';
import { synchronizeAccountAgent } from '../../src/access/account-agent-effect.ts';
import { ACCOUNT_ROLE_BITS } from '../../src/history/contract/index.ts';
import { routeOf } from '../../src/route/route.ts';
import { accountErasureFixture } from './support/account-erasure-fixture.ts';
import { accountErasureWorker } from './support/account-erasure-worker.ts';
import { createBody } from '../zones/resource-fixture.ts';

test('actual Semantic and Zone minimization plus shared receiving custody permits one truthful participant acknowledgement', async () => {
  const f = await accountErasureFixture();
  let worker: Awaited<ReturnType<typeof accountErasureWorker>> | undefined;
  try {
    const author = await f.author();
    const acceptor = await f.author();
    await f.grant(GLOBAL_CONTEXT, acceptor, ['context:accept', 'context:adopt', 'zone:create']);
    await f.grant(GLOBAL_CONTEXT, author, ['zone:create', 'moderation:takedown']);
    const created = await f.call(author, 'POST', '/v1/subjects', {
      type: 'schema:Person',
      labels: { en: 'Communal person' },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const subject = created.body.subject.id as string;
    const publicValue = `https://example.test/public/${randomUUID()}`;
    const published = await f.call(author, 'POST', `/v1/subjects/${subject}/candidates`, {
      statement: {
        property: { id: 'schema:url' },
        value: { type: 'value', content: publicValue },
        references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: publicValue } }] }],
      },
    });
    expect(published.status, JSON.stringify(published.body)).toBe(201);
    const publicCandidate = published.body.candidate as string;
    const accepted = await f.call(acceptor, 'POST', `/v1/subjects/${subject}/candidates/${publicCandidate}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const adopted = await f.call(acceptor, 'POST', `/v1/subjects/${subject}:adopt`, {
      context: GLOBAL_CONTEXT,
      property: 'schema:url',
      mode: 'replace',
      selection: [{ candidate: publicCandidate, rank: 'normal' }],
      expected_head: null,
    });
    expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
    const privateValue = accountAgentId(author.accountId);
    const privateProposal = await f.call(author, 'POST', `/v1/subjects/${subject}/candidates`, {
      statement: { property: { id: 'rezics:penNameOf' }, value: { type: 'value', content: privateValue } },
    });
    expect(privateProposal.status, JSON.stringify(privateProposal.body)).toBe(201);
    const privateCandidate = privateProposal.body.candidate as string;
    const source = await f.db.admin.query<{ recorded_transaction_id: string }>(
      `SELECT r.recorded_transaction_id FROM semantic.candidate c
      JOIN semantic.revision r USING(route,subject_id,revision)
      WHERE c.route=$1 AND c.subject_id=$2 AND c.candidate_id=$3`,
      [routeOf(subject), subject, privateCandidate],
    );
    expect(source.rows).toHaveLength(1);
    const publicSource = await f.db.admin.query<{ recorded_transaction_id: string }>(
      `SELECT r.recorded_transaction_id FROM semantic.candidate c
      JOIN semantic.revision r USING(route,subject_id,revision)
      WHERE c.route=$1 AND c.subject_id=$2 AND c.candidate_id=$3`,
      [routeOf(subject), subject, publicCandidate],
    );
    expect(publicSource.rows).toHaveLength(1);
    const partition = Math.floor(routeOf(subject)! / 16);
    const privateEvents = await f.db.admin.query<{ position: string; event_seq: number }>(
      `SELECT o.position::text,o.event_seq FROM editorial.write_basis b JOIN core.outbox o USING(partition_no,position)
      WHERE b.partition_no=$1 AND b.transaction_id=$2 ORDER BY o.event_seq LIMIT 100`,
      [partition, source.rows[0]!.recorded_transaction_id],
    );
    expect(privateEvents.rows.length).toBeGreaterThan(0);
    const zones: string[] = [];
    for (const archived of [false, true]) {
      const input = createBody();
      input.configuration.scope = [];
      input.configuration.labels.en = `Private owner payload ${randomUUID()}`;
      const zone = await f.call(author, 'POST', '/v1/zones', input);
      expect(zone.status, JSON.stringify(zone.body)).toBe(201);
      zones.push(zone.body.zone.id);
      const readable = await f.call(author, 'GET', `/v1/zones/${zone.body.zone.id}/configuration`);
      expect(readable.status, JSON.stringify(readable.body)).toBe(200);
      expect(readable.body.configuration).toEqual(input.configuration);
      if (archived) {
        const removed = await f.call(author, 'DELETE', `/v1/zones/${zone.body.zone.id}`, undefined, {
          'if-match': JSON.stringify(zone.body.zone.revision),
        });
        expect(removed.status, JSON.stringify(removed.body)).toBe(200);
      }
    }
    // The last editor of a surviving owner's private Zone has provenance
    // to retire, but the Zone itself belongs to that separate owner.
    const survivorInput = createBody();
    survivorInput.configuration.scope = [];
    const survivor = await f.call(acceptor, 'POST', '/v1/zones', survivorInput);
    expect(survivor.status, JSON.stringify(survivor.body)).toBe(201);
    const survivingId = survivor.body.zone.id as string;
    let revision = survivor.body.zone.revision;
    for (const action of ['takedown', 'releaseTakedown']) {
      const changed = await f.call(
        author,
        'POST',
        `/v1/zones/${survivingId}:${action}`,
        { pointers: ['/labels/en'] },
        { 'if-match': JSON.stringify(revision) },
      );
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      revision = changed.body.zone.revision;
    }
    const before = await f.call(undefined, 'GET', `/v1/subjects/${subject}`);
    expect(before.status, JSON.stringify(before.body)).toBe(200);
    expect(JSON.stringify(before.body)).toContain(publicValue);
    // The worker has never run for this person. A late activation must observe the tombstone
    // and must not create a derived agent or turn an unused family into an applied role.
    const unused = await f.person();
    const unusedDeletion = await f.tombstone(unused);
    const deletion = await f.tombstone(author);
    // The supplied default worker must perform every mutation and the separate native ACK.
    // No test-generated acknowledgement, custody receipt or progress row can satisfy this case.
    worker = await accountErasureWorker(f.db.url);
    const deadline = Date.now() + 180_000;
    let status = await f.status(author.accountId);
    let empty = await f.status(unused.accountId);
    while (
      (status?.participants.semantic?.outcome === 'pending' || empty?.participants.semantic?.outcome === 'pending') &&
      Date.now() < deadline
    ) {
      await Bun.sleep(100);
      status = await f.status(author.accountId);
      empty = await f.status(unused.accountId);
    }
    expect(empty?.at).toBe(unusedDeletion.result.at);
    expect(empty?.participants.semantic).toEqual({ outcome: 'none', retained: [] });
    const absence = await f.db.admin.query(
      `SELECT p.applied,p.custody_complete,t.complete,t.consumed
       FROM semantic.erasure_progress p JOIN semantic.erasure_source_terminal t USING(route,account_id,at)
       WHERE p.route=$1 AND p.account_id=$2 AND t.source_partition=4095
         AND NOT EXISTS (SELECT FROM semantic.erasure_shared_custody c WHERE c.account_id=p.account_id)`,
      [routeOf(unused.accountId), unused.accountId],
    );
    expect(absence.rows).toEqual([{ applied: false, custody_complete: true, complete: true, consumed: true }]);
    expect(status?.at).toBe(deletion.result.at);
    expect(status?.participants.semantic).toEqual({ outcome: 'erased', retained: [] });
    expect(status?.participants).not.toHaveProperty('zones');
    // Match both physical roles to every original slot and History's exact receiving scope.
    const copies = await f.db.admin.query(
      `SELECT c.role,o.event_seq FROM semantic.erasure_shared_custody c
       JOIN core.outbox o ON (o.partition_no,o.position)=(c.partition_no,c.outbox_position)
       JOIN core.history_family_watch w ON w.partition_no=c.partition_no AND w.artifact_type='outbox-event/v1'
         AND w.source_key=jsonb_build_array(c.outbox_position::text,o.event_seq)
       JOIN core.history_locator l ON (l.partition_no,l.artifact_type,l.locator)=(w.partition_no,w.artifact_type,w.locator)
       JOIN core.history_receiving_proof r ON (r.partition_no,r.account_route,r.account_id,r.artifact_type,r.locator)=
         (l.partition_no,l.account_route,l.account_id,l.artifact_type,l.locator)
       JOIN access.erasure e ON (e.route,e.account_id)=(r.account_route,r.account_id)
       WHERE c.partition_no=$1 AND c.account_id=$2 AND c.transaction_id=$3 AND c.outbox_position=$4
         AND c.state='verified' AND c.next_event=c.event_count AND c.event_count=o.event_count
         AND o.payload_state='minimized' AND l.account_id=c.account_id AND l.state='minimized'
         AND r.barrier_version=e.version AND r.barrier_at=e.at::text
         AND ((c.role='actor' AND l.roles & $5::integer <> 0) OR (c.role='operator' AND l.roles & $6::integer <> 0))
       ORDER BY c.role,o.event_seq`,
      [
        partition,
        author.accountId,
        source.rows[0]!.recorded_transaction_id,
        privateEvents.rows[0]!.position,
        ACCOUNT_ROLE_BITS.actor,
        ACCOUNT_ROLE_BITS.operator,
      ],
    );
    expect(copies.rows).toEqual(
      ['actor', 'operator'].flatMap((role) => privateEvents.rows.map(({ event_seq }) => ({ role, event_seq }))),
    );
    const privateRow = await f.db.admin.query(
      `SELECT statement FROM semantic.candidate WHERE route=$1 AND subject_id=$2 AND candidate_id=$3`,
      [routeOf(subject), subject, privateCandidate],
    );
    expect(JSON.stringify(privateRow.rows)).not.toContain(privateValue);
    const attribution = await f.db.admin.query(
      `SELECT principal_id,requested_by FROM editorial.write_basis
      WHERE partition_no=$1 AND transaction_id=ANY($2::uuid[])`,
      [partition, [source.rows[0]!.recorded_transaction_id, publicSource.rows[0]!.recorded_transaction_id]],
    );
    expect(JSON.stringify(attribution.rows)).not.toContain(author.accountId);
    const events = await f.db.admin.query(
      `SELECT data FROM core.outbox WHERE partition_no=$1 AND position=$2 AND event_seq=ANY($3::integer[])`,
      [partition, privateEvents.rows[0]!.position, privateEvents.rows.map(({ event_seq }) => event_seq)],
    );
    expect(events.rows).toHaveLength(privateEvents.rows.length);
    for (const row of events.rows) {
      expect(JSON.stringify(row.data)).not.toContain(privateValue);
    }
    for (const zone of zones) {
      const row = await f.db.admin.query(
        `SELECT configuration,mounts,owner_id,state,restore_until FROM zones.zone WHERE route=$1 AND zone_id=$2`,
        [routeOf(zone), zone],
      );
      expect(row.rows).toEqual([
        { configuration: null, mounts: [], owner_id: null, state: 'purged', restore_until: null },
      ]);
    }
    const branches = await f.db.admin.query(
      `SELECT z.zone_id FROM zones.zone z
       JOIN semantic.erasure_zone_terminal t ON (t.partition_no,t.record_key)=(z.route/16,z.erasure_key)
       JOIN semantic.erasure_progress p ON p.job_id=t.job_id AND p.at=t.at AND p.source_version=t.version
       WHERE p.route=$1 AND p.account_id=$2 AND z.zone_id=ANY($3::uuid[]) AND z.route=p.route
         AND (z.transaction_id,z.revision,z.lifecycle_revision,z.xmin)=
           (t.terminal_transaction,t.terminal_revision,t.terminal_lifecycle,t.xmin)
         AND t.terminal_revision>t.owner_revision AND z.write_fenced
       ORDER BY z.zone_id`,
      [routeOf(author.accountId), author.accountId, zones],
    );
    expect(branches.rows.map(({ zone_id }) => zone_id)).toEqual([...zones].sort());
    const stillOwned = await f.db.admin.query(
      `SELECT state,owner_id,configuration,write_fenced FROM zones.zone WHERE route=$1 AND zone_id=$2`,
      [routeOf(survivingId), survivingId],
    );
    expect(stillOwned.rows).toEqual([
      { state: 'active', owner_id: acceptor.accountId, configuration: survivorInput.configuration, write_fenced: false },
    ]);
    const retained = await f.call(undefined, 'GET', `/v1/subjects/${subject}`);
    expect(retained.status, JSON.stringify(retained.body)).toBe(200);
    expect(JSON.stringify(retained.body)).toContain(publicValue);
    expect(JSON.stringify(retained.body)).not.toContain(author.handle);
    const ack = () =>
      f.db.admin.query(
        `SELECT xmin::text AS commit, outcome, retained FROM access.erasure_acknowledgement
      WHERE route=$1 AND account_id=$2 AND participant='semantic'`,
        [routeOf(author.accountId), author.accountId],
      );
    const original = await ack();
    expect(original.rows).toHaveLength(1);
    const owner = await f.db.admin.query(
      `SELECT p.workflow_id,p.job_id,p.custody_complete,p.xmin::text AS commit,i.inputs::text
       FROM semantic.erasure_progress p JOIN dbos.workflow_input i ON i.workflow_uuid=p.workflow_id
       WHERE p.route=$1 AND p.account_id=$2`,
      [routeOf(author.accountId), author.accountId],
    );
    expect(owner.rows[0]).toMatchObject({ custody_complete: true, commit: original.rows[0].commit });
    expect(owner.rows[0].inputs).toContain(owner.rows[0].job_id);
    expect(JSON.stringify(owner.rows)).not.toContain(author.accountId);
    await worker.crash();
    worker = undefined;
    await synchronizeAccountAgent(f.db.pool, author.accountId);
    await synchronizeAccountAgent(f.db.pool, author.accountId);
    worker = await accountErasureWorker(f.db.url);
    expect((await ack()).rows).toEqual(original.rows);
    const late = await f.call(author, 'POST', '/v1/subjects', {
      type: 'schema:Person',
      labels: { en: 'Late private producer' },
    });
    expect([401, 403]).toContain(late.status);
    expect((await ack()).rows).toEqual(original.rows);
  } finally {
    try {
      await worker?.crash();
    } finally {
      await f.close();
    }
  }
}, 420_000);
