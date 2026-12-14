import '../../src/http/kernel.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { createHash, createHmac } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { slowModeFixture } from './support/slow-mode-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);

let f: Awaited<ReturnType<typeof slowModeFixture>>;
let threads: Awaited<ReturnType<typeof f.thread>>[];

const key = () => crypto.randomUUID();

const read = (actor: 'moderator' | 'other') =>
  actor === 'moderator' ? f.asModerator('GET', f.path) : f.call('GET', f.path, undefined, { other: true });

// Advance the trusted clock between the two real checks of the reader's admission.
async function readAcross(change: () => Promise<void>) {
  const observer = observeSql(f.pool);
  try {
    await read('other');
    const query = observer.records.find(
      ({ statement }) =>
        statement.includes('FROM content.publication_slow_actor') &&
        statement.includes('FROM content.publication_slow_permit'),
    );
    if (!query) throw new Error('Missing admission read');
    const hold = observer.hold({ statement: query.statement }, 'after');
    const response = f.call('GET', `/v1/threads/${threads[0]!.id}/reading-page`, undefined, { other: true });
    try {
      await Promise.race([
        hold.entered,
        response.then(() => {
          throw new Error('Reading page skipped admission');
        }),
      ]);
      await change();
    } finally {
      hold.release();
    }
    return await response;
  } finally {
    await observer.close();
  }
}

const post = (actor: 'moderator' | 'other', threadId: string) => {
  const url = `/v1/threads/${threadId}/posts`;
  const input = { body: fromPlainText('A slow-mode journey reply'), licence: 'MIT' };
  return actor === 'moderator' ? f.asModerator('POST', url, input) : f.call('POST', url, input, { other: true });
};

function actorKey(accountId: string): Buffer {
  return createHmac('sha256', f.system.routeKey).update(`content.board.slow-mode.actor\n${accountId}`).digest();
}

function legacyActorKey(accountId: string): Buffer {
  return createHmac('sha256', f.system.routeKey)
    .update(`content.board.slow-mode\n${f.policyId}\n${accountId}`)
    .digest();
}

async function addActor(key: Buffer) {
  const route = routeOf(f.policyId)!;
  await f.pool.query(
    `INSERT INTO content.publication_slow_actor(route,board_id,actor_key,posted_at,next_episode)
     VALUES ($1,$2,$3,NULL,0) ON CONFLICT (route,board_id,actor_key) DO UPDATE SET posted_at=NULL`,
    [route, f.policyId, key],
  );
}

async function addPermit(actor: Buffer, state: 'reserved' | 'in_flight', suffix: string) {
  const route = routeOf(f.policyId)!;
  await f.pool.query(
    `INSERT INTO content.publication_slow_permit
       (route,board_id,actor_key,command_key,request_digest,thread_route,command_kind,generation,
        security_episode,interval_seconds,state)
     SELECT route,board_id,$3,$4,$5,$6,'content.post.create',1,security_episode,interval_seconds,$7
     FROM content.publication_slow_mode WHERE route=$1 AND board_id=$2`,
    [
      route,
      f.policyId,
      actor,
      createHash('sha256').update(`slow permit key:${suffix}`).digest(),
      createHash('sha256').update(`slow permit digest:${suffix}`).digest(),
      routeOf(threads[0]!.id)!,
      state,
    ],
  );
}

async function addCompletedHistory(actor: Buffer, from: number, to: number) {
  const count = to - from;
  if (count <= 0) return;
  const commands = Array.from({ length: count }, (_, index) =>
    createHash('sha256')
      .update(`retained slow command:${from + index + 1}`)
      .digest(),
  );
  const digests = Array.from({ length: count }, (_, index) =>
    createHash('sha256')
      .update(`retained slow request:${from + index + 1}`)
      .digest(),
  );
  await f.pool.query(
    `INSERT INTO content.publication_slow_permit
       (route,board_id,actor_key,command_key,request_digest,thread_route,command_kind,generation,
        security_episode,interval_seconds,state,recovery_from_state,updated_at,completed_at)
     SELECT $1,$2,$3,entry.command_key,entry.request_digest,$4,'content.post.create',
            $5 + entry.position,1,300,'complete',NULL,clock_timestamp(),clock_timestamp()
     FROM unnest($6::bytea[],$7::bytea[]) WITH ORDINALITY
       AS entry(command_key,request_digest,position)`,
    [routeOf(f.policyId), f.policyId, actor, routeOf(threads[0]!.id), from, commands, digests],
  );
}

async function addUnrelatedReservations(from: number, to: number) {
  const count = to - from;
  if (count <= 0) return;
  const actorKeys = Array.from({ length: count }, (_, index) =>
    createHmac('sha256', f.system.routeKey)
      .update(`slow unrelated actor:${from + index + 1}`)
      .digest(),
  );
  const commandKeys = Array.from({ length: count }, (_, index) =>
    createHash('sha256')
      .update(`slow unrelated command:${from + index + 1}`)
      .digest(),
  );
  const digests = Array.from({ length: count }, (_, index) =>
    createHash('sha256')
      .update(`slow unrelated request:${from + index + 1}`)
      .digest(),
  );
  const route = routeOf(f.policyId)!;
  await f.pool.query(
    `INSERT INTO content.publication_slow_actor(route,board_id,actor_key,posted_at,next_episode)
     SELECT $1,$2,actor_key,NULL,0 FROM unnest($3::bytea[]) AS actor_key
     ON CONFLICT (route,board_id,actor_key) DO NOTHING`,
    [route, f.policyId, actorKeys],
  );
  await f.pool.query(
    `INSERT INTO content.publication_slow_permit
       (route,board_id,actor_key,command_key,request_digest,thread_route,command_kind,generation,
        security_episode,interval_seconds,state,recovery_from_state,updated_at)
     SELECT m.route,m.board_id,entry.actor_key,entry.command_key,entry.request_digest,$3,'content.post.create',1,
            m.security_episode,m.interval_seconds,'reserved',NULL,clock_timestamp()
     FROM unnest($4::bytea[],$5::bytea[],$6::bytea[])
       AS entry(actor_key,command_key,request_digest)
     JOIN content.publication_slow_mode m ON m.route=$1 AND m.board_id=$2`,
    [route, f.policyId, routeOf(threads[0]!.id), actorKeys, commandKeys, digests],
  );
}

beforeAll(async () => {
  f = await slowModeFixture();
  threads = [await f.thread(), await f.thread()];
});

afterAll(async () => {
  await f?.close();
});

test('complete policy journey, fresh pending classification and bounded retained-history reads', async () => {
  for (const intervalSeconds of [0, 45, 300, 86400]) {
    const result = await f.set(intervalSeconds);
    expect(result.status).toBe(200);
    expect(result.value.intervalSeconds).toBe(intervalSeconds);
  }
  for (const body of [{}, { intervalSeconds: -1 }, { intervalSeconds: 86401 }, { intervalSeconds: 45.5 }]) {
    const result = await f.asModerator('PUT', f.path, body);
    expect(result.status).toBe(400);
  }

  const interval = await f.set(300);
  expect(interval.status).toBe(200);
  expect((await post('other', threads[0]!.id)).status).toBe(201);
  const ordinary = await read('other');
  expect(ordinary.value.admissionState).toBe('interval');
  expect(ordinary.value.exempt).toBe(false);
  expect((await post('other', threads[1]!.id)).status).toBe(429);
  const review = await f.call('GET', `/v1/publication-places/${f.placeId}/slow-mode?kind=review`, undefined, {
    other: true,
  });
  expect(review).toMatchObject({ status: 200, value: { intervalSeconds: 0, admissionState: 'ready' } });

  // Changing the interval reuses the last admitted instant. Cross the shorter boundary within the Auth lifetime.
  expect((await f.set(45)).status).toBe(200);
  const eligibleAt = Date.parse((await read('other')).value.nextEligibleAt);
  expect(eligibleAt).toBe(Date.parse(ordinary.value.nextEligibleAt) - 255_000);
  await f.system.clock.setCommandTime(new Date(eligibleAt - 1).toISOString());
  expect((await post('other', threads[1]!.id)).status).toBe(429);
  await f.system.clock.setCommandTime(new Date(eligibleAt).toISOString());
  expect((await post('other', threads[1]!.id)).status).toBe(201);
  expect((await f.set(300)).status).toBe(200);
  const later = await read('other');
  expect(Date.parse(later.value.nextEligibleAt)).toBe(eligibleAt + 300_000);
  const ticking = await readAcross(() => f.system.clock.setCommandTime(new Date(eligibleAt + 1_100).toISOString()));
  expect(ticking).toMatchObject({
    status: 200,
    value: {
      slowMode: { state: 'current', admissionState: 'interval', retryAfterSeconds: 299, retryAt: later.value.retryAt },
    },
  });

  const reservationKey = actorKey(f.system.actors.author.actor.accountId);
  await addActor(reservationKey);
  await addPermit(reservationKey, 'in_flight', 'writer-reservation');
  await f.pool.query('UPDATE content.publication_slow_mode SET in_flight_count=1 WHERE route=$1 AND board_id=$2', [
    routeOf(f.policyId),
    f.policyId,
  ]);
  expect((await f.set(45)).status).toBe(503);
  await f.pool.query('DELETE FROM content.publication_slow_permit WHERE route=$1 AND board_id=$2 AND actor_key=$3', [
    routeOf(f.policyId),
    f.policyId,
    reservationKey,
  ]);
  await f.pool.query('UPDATE content.publication_slow_mode SET in_flight_count=0 WHERE route=$1 AND board_id=$2', [
    routeOf(f.policyId),
    f.policyId,
  ]);
  expect((await read('moderator')).value.intervalSeconds).toBe(300);

  expect((await f.set(86400)).status).toBe(200);
  const exempt = await read('moderator');
  expect(exempt.value).toMatchObject({ canChange: true, exempt: true, admissionState: 'ready' });
  expect((await post('moderator', threads[1]!.id)).status).toBe(201);

  const replayKey = key();
  expect((await f.set(45, replayKey)).status).toBe(200); // The server commits; discard this response as if it was lost.
  await f.pool.query(
    `DELETE FROM access.resource_grant
     WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'`,
    [routeOf(f.placeId), f.placeId, f.system.actors.moderator.actor.accountId],
  );
  const replay = await f.set(45, replayKey);
  expect(replay.status).toBe(403);
  expect(replay.value).not.toHaveProperty('intervalSeconds');
  expect((await read('moderator')).value).toMatchObject({ canChange: false, exempt: false });
  expect((await f.set(300)).status).toBe(403);

  const currentKey = actorKey(f.system.actors.other.actor.accountId);
  const legacyKey = legacyActorKey(f.system.actors.other.actor.accountId);
  await addActor(currentKey);
  await addActor(legacyKey);
  await addPermit(currentKey, 'reserved', 'fresh-current-key');
  await addPermit(legacyKey, 'reserved', 'fresh-legacy-key');
  expect((await read('other')).value.admissionState).toBe('pending');
  const pending = await readAcross(() => f.system.clock.setCommandTime(new Date(eligibleAt + 1_200).toISOString()));
  expect(pending).toMatchObject({
    status: 200,
    value: {
      slowMode: { state: 'current', admissionState: 'pending', retryAt: new Date(eligibleAt + 2_200).toISOString() },
    },
  });
  await f.pool.query('DELETE FROM content.publication_slow_permit WHERE route=$1 AND board_id=$2 AND actor_key=$3', [
    routeOf(f.policyId),
    f.policyId,
    currentKey,
  ]);
  expect((await read('other')).value.admissionState).toBe('pending');
  const changed = await readAcross(async () => {
    await f.pool.query('DELETE FROM content.publication_slow_permit WHERE route=$1 AND board_id=$2 AND actor_key=$3', [
      routeOf(f.policyId),
      f.policyId,
      legacyKey,
    ]);
  });
  expect(changed).toMatchObject({ status: 200, value: { slowMode: { state: 'unavailable', retryable: true } } });
  expect((await read('other')).value.admissionState).toBe('ready');

  async function measureStatus() {
    const observer = observeSql(f.pool);
    try {
      const result = await read('other');
      expect(result).toMatchObject({ status: 200, value: { admissionState: 'ready' } });
      const probes = observer.records.filter(
        ({ statement }) =>
          statement.includes('FROM content.publication_slow_actor') &&
          statement.includes('FROM content.publication_slow_permit'),
      );
      expect(probes).toHaveLength(2);
      return {
        probe: probes[0]!,
        cost: { statements: observer.records.length, responseBytes: Buffer.byteLength(JSON.stringify(result.value)) },
      };
    } finally {
      await observer.close();
    }
  }

  const baseline = await measureStatus();
  for (const grow of [addCompletedHistory.bind(null, currentKey), addUnrelatedReservations]) {
    let previous = 0;
    for (const size of [256, 1024, 4096]) {
      await grow(previous, size);
      previous = size;
      expect((await measureStatus()).cost).toEqual(baseline.cost);
    }
  }
  // Explain the mounted status query and the exact actor keys it bound, after both populations have grown.
  await f.pool.query('ANALYZE content.publication_slow_actor, content.publication_slow_permit');
  const plan = await f.pool.query<{ 'QUERY PLAN': string }>(
    `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) ${baseline.probe.statement}`,
    [...baseline.probe.parameters],
  );
  const planText = plan.rows.map((row) => row['QUERY PLAN']).join('\n');
  expect(planText).toContain('board_slow_actor_pkey');
  expect(planText).toContain('board_slow_permit_one_active_actor_idx');
  expect(planText).not.toMatch(/Seq Scan on (?:content\.)?publication_slow_permit/i);
});
