import { afterAll, expect, test } from 'bun:test';
import { routeOf } from '../../src/route/route.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { closeCommunityDrivers, communityFixtureRuntime, createCommunityDriver } from './community-driver.ts';

afterAll(closeCommunityDrivers);

type Arrival = { id: string; at: string; started: number; community?: number; content?: number; delivery?: number };
type Observed = { slot: number; community: boolean; content: boolean; delivery: boolean; global_pending: boolean };

// Independent deletion arrivals keep coming while previous Content slow-mode
// continuations reach their native T + 30s. Each clock starts at its request.
test('delayed Content continuations coexist with new Community obligations on the shared production worker', async () => {
  const count = 8;
  const spacing = 7_500;
  const erasureRequests = new Map<string, string>();
  const driver = await createCommunityDriver({ erasureRequests });
  const { system } = communityFixtureRuntime();
  const pool = system.database.pool;
  const deletion = accountDeletionRuntime(system);
  const people = [];
  for (let index = 0; index < count; index++) people.push(await deletion.person());
  await driver.settle();
  const requests: Arrival[] = [];
  const began = performance.now();
  const measure = async () => {
    const input = requests.map(({ id, at }, slot) => ({ slot, id, at, route: routeOf(id) }));
    const { rows } = await pool.query<Observed>(
      `SELECT r.slot,
          e.completed_at IS NULL AND NOT EXISTS(
              SELECT FROM access.erasure_acknowledgement a WHERE a.route=e.route AND a.account_id=e.account_id
                  AND a.participant='semantic') AS global_pending,
          coalesce(m.phase='complete' AND NOT m.phase_pending AND m.cursor IS NULL AND
              EXISTS(SELECT FROM access.erasure_acknowledgement a WHERE a.route=e.route AND a.account_id=e.account_id
                 AND a.participant='community' AND a.outcome='none'),false) AS community,
          coalesce(c.phase='complete' AND NOT c.phase_pending AND c.cursor IS NULL AND
              EXISTS(SELECT FROM access.erasure_acknowledgement a WHERE a.route=e.route AND a.account_id=e.account_id
                 AND a.participant='content'),false) AS content,
          EXISTS(SELECT FROM access.erasure_acknowledgement a WHERE a.route=e.route AND a.account_id=e.account_id
             AND a.participant='delivery') AS delivery
        FROM jsonb_to_recordset($1::jsonb) r(slot integer,id uuid,at timestamptz,route integer)
        JOIN access.erasure e ON (e.route,e.account_id)=(r.route,r.id)
        LEFT JOIN community.account_erasure_progress m ON (m.route,m.account_id,date_trunc('milliseconds',m.erased_at))=(r.route,r.id,r.at)
        LEFT JOIN content.account_erasure_progress c ON (c.route,c.account_id,date_trunc('milliseconds',c.erased_at))=(r.route,r.id,r.at)
        WHERE e.version=1 AND date_trunc('milliseconds',e.at)=r.at`,
      [JSON.stringify(input)],
    );
    expect(rows.length).toBe(input.length);
    const now = performance.now();
    for (const row of rows) {
      expect(row.global_pending).toBe(true);
      const current = requests[row.slot]!;
      for (const participant of ['community', 'content', 'delivery'] as const)
        if (row[participant]) current[participant] ??= Math.ceil(now - current.started);
    }
  };
  const finished = () => requests.every(({ community, delivery, content }) => community && delivery && content);
  // Observe all admitted requests together instead of serially resetting any
  // participant's deadline. Issuance is independent of previous receipts.
  for (;;) {
    const now = performance.now();
    const slot = requests.length;
    if (slot < count && now >= began + spacing * slot) {
      const { accountId, at } = await deletePersona({ version: 1, pool, auth: deletion.auth }, people[slot]!);
      erasureRequests.set(accountId, at);
      requests.push({ id: accountId, at, started: now });
    }
    await measure();
    if (requests.length === count && (finished() || now - requests[count - 1]!.started >= 90_000)) break;
    await Bun.sleep(
      Math.max(
        0,
        Math.min(250, requests.length === count ? 250 : began + spacing * requests.length - performance.now()),
      ),
    );
  }
  const input = requests.map(({ id, at }, slot) => ({ slot, id, at, route: routeOf(id) }));
  // Prove an earlier account actually posted work after its slow-mode
  // delay while another account's Community chain was already in flight.
  const { rows } = await pool.query<{ overlap: boolean }>(
    `WITH arrivals AS (
      SELECT * FROM jsonb_to_recordset($1::jsonb) r(slot integer,id uuid,at timestamptz,route integer)
    ), fresh AS (
      SELECT r.slot,opening.created_at,done.completed_at
      FROM arrivals r JOIN community.account_erasure_progress m ON (m.route,m.account_id,date_trunc('milliseconds',m.erased_at))=(r.route,r.id,r.at)
      JOIN dbos.workflow_status opening ON opening.workflow_uuid='community-account-erasure:'||m.job_id::text||':close:0'
      JOIN dbos.workflow_status done ON done.workflow_uuid='community-account-erasure:'||m.job_id::text||':proof:'||(m.step-1)
      WHERE opening.name='community.account-erasure.step' AND done.name=opening.name
         AND opening.queue_name='governance' AND done.queue_name=opening.queue_name
         AND done.status='SUCCESS'
    ) SELECT EXISTS (
      SELECT FROM arrivals a JOIN content.account_erasure_progress c ON c.route=a.route AND c.account_id=a.id
      JOIN dbos.workflow_status w ON split_part(w.workflow_uuid,':',2)=c.job_id::text
      JOIN fresh f ON f.slot>a.slot AND w.created_at BETWEEN f.created_at AND f.completed_at
      WHERE w.name='content.account-erasure.step' AND w.queue_name='governance' AND w.status='SUCCESS'
         AND split_part(w.workflow_uuid,':',3) NOT IN ('close','favorites','slow-mode')
         AND w.created_at>=extract(epoch from a.at)*1000+30_000
    ) AS overlap`,
    [JSON.stringify(input)],
  );
  expect(erasureRequests.size).toBe(count);
  expect(rows[0]?.overlap).toBe(true);
  for (const item of requests) {
    expect(item.community ?? Infinity).toBeLessThanOrEqual(30_000);
    expect(item.delivery ?? Infinity).toBeLessThanOrEqual(90_000);
    expect(item.content ?? Infinity).toBeLessThanOrEqual(90_000);
  }
  await driver.settle();
}, 240_000);
