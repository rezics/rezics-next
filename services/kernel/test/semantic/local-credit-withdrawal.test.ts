import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { readCandidateDisclosure } from '../../src/semantic/disclosure.ts';
import { LINKS_CHANGED } from '../../src/semantic/events.ts';
import { positionKey } from '../../src/semantic/link-keys.ts';
import { contextRelationRepair, linkProjection } from '../../src/semantic/links.ts';
import {
  readNextRelationPublication,
  readRelationPublication,
  relationPublicationSource,
} from '../../src/semantic/relation-publication.ts';
import { createDeletionFixture } from './support/deletion-fixture.ts';

const f = await createDeletionFixture();
beforeAll(f.setup);
afterAll(f.close);

test('local author withdrawal survives an interrupted inverse, unpin while hidden and superseded restore', async () => {
  const property = 'schema:author';
  const target = await f.person();
  const created = await f.call('POST', '/v1/subjects', 'owner', {
    type: 'schema:Book',
    labels: { en: 'Pinned credits' },
  });
  f.status(created, 201);
  const subject = created.body.subject.id as string;
  const route = routeOf(subject)!;
  const partition = partitionOf(route);
  const holder = `/v1/subjects/${subject}`;
  async function propose(position: string) {
    const response = await f.call('POST', `${holder}/candidates`, 'owner', {
      statement: { ...f.cited(property, target), qualifiers: [f.snak('schema:position', position)] },
    });
    f.status(response, 201);
    const candidate = response.body.candidate as string;
    await f.accept({ subject, candidate });
    return candidate;
  }
  async function select(context: string, candidate: string, head: number | null) {
    const response = await f.call('POST', `${holder}:adopt`, context === GLOBAL_CONTEXT ? 'editor' : 'owner', {
      context,
      property,
      target,
      mode: 'replace',
      expected_head: head,
      selection: [{ candidate, rank: 'normal' }],
    });
    f.status(response, 200);
    return response.body.adoption.head as number;
  }
  const original = await propose('1');
  const global = await select(GLOBAL_CONTEXT, original, null);
  const pins: string[] = [];
  // One unfiltered key leaves one live pin beyond the first 64-Context plan.
  for (let i = 0; i < 65; i++) {
    const response = await f.call('POST', '/v1/contexts', 'owner', { labels: { en: `Readers ${i}` } });
    f.status(response, 201);
    const context = response.body.context.id as string;
    await select(context, original, null);
    pins.push(context);
  }
  pins.sort();
  const replacement = await propose('2');
  await select(GLOBAL_CONTEXT, replacement, global);
  await f.caughtUp(subject);

  async function mirrors(outbound: string[], inbound = outbound) {
    const { rows } = await f.admin.query(
      `SELECT 'out' AS side, context_id::text AS context, statement_id::text AS candidate, suppressed, order_key
       FROM semantic.outbound_link WHERE route=$1 AND subject_id=$2 AND target_subject_id=$3 AND property=$4 AND present
       UNION ALL
       SELECT 'in', context_id::text, statement_id::text, suppressed, order_key
       FROM semantic.inbound_link WHERE route=$5 AND source_subject_id=$2 AND subject_id=$3 AND property=$4 AND present`,
      [route, subject, target, property, routeOf(target)],
    );
    for (const [side, expected] of [
      ['out', outbound],
      ['in', inbound],
    ] as const) {
      const current = rows.filter((row) => row.side === side);
      const selected = current.filter((row) => row.candidate === original);
      expect(selected.map((row) => row.context).sort()).toEqual([...expected].sort());
      expect(selected.every((row) => !row.suppressed && row.order_key === positionKey('1'))).toBe(true);
      expect(current.filter((row) => row.context === GLOBAL_CONTEXT)).toMatchObject([
        { candidate: replacement, suppressed: false },
      ]);
      expect(
        current
          .filter((row) => row.candidate === replacement && row.suppressed)
          .map((row) => row.context)
          .sort(),
      ).toEqual(pins.filter((id) => id !== unpinned).sort());
    }
  }
  let unpinned: string | undefined;
  await mirrors(pins);
  const path = f.path({ subject, candidate: original });
  const key = `"${randomUUID()}"`;
  const remove = () => f.call('DELETE', path, 'owner', undefined, key);
  const disclosure = () => readCandidateDisclosure(f.admin, { subject, candidate: original });
  f.status(await remove(), 200);
  const denied = await disclosure();
  expect(denied?.disclosed).toBe(false);
  f.status(await remove(), 200);
  expect(await disclosure()).toEqual(denied);

  const next = (await readNextRelationPublication(f.admin, partition))!;
  const origin = { partition, epoch: next.origin_epoch, position: BigInt(next.origin_position) };
  const pending = (await readRelationPublication(f.admin, origin))!;
  const envelope = (await readCommittedProjectionEnvelope(f.admin, origin, 64, 'projector'))!;
  const source = relationPublicationSource(envelope, pending);
  expect(source).toMatchObject({
    subject,
    localCredit: { action: 'withdraw' },
    changes: [{ statement: original, present: false }],
  });
  expect(envelope.events.filter(({ type }) => type === LINKS_CHANGED)).toHaveLength(1);
  expect(JSON.stringify(pending.origin_input)).not.toContain('order_key');
  expect(relationPublicationSource({ ...envelope, events: [] }, pending)).toBeNull();

  // The hidden original no longer appears in this edit's before view.
  await select(pins[0]!, replacement, 1);
  const pause = new Error('Stop before inverse');
  const relay = linkProjection(f.pool, contextRelationRepair(f.pool, f.routeKey));
  let interrupted = false;
  for (let i = 0; !interrupted && i < 24; i++) {
    try {
      await withQueryAccounting(
        {
          connection: (dispatch) => dispatch(),
          query(sql, _params, dispatch) {
            if (sql.includes('INSERT INTO semantic.inbound_link (')) throw pause;
            return dispatch();
          },
        },
        () => relay.run(partition),
      );
    } catch (error) {
      if (error !== pause) throw error;
      interrupted = true;
    }
  }
  expect(interrupted).toBe(true);
  expect((await readRelationPublication(f.admin, origin))?.repair_page).toBeTruthy();
  await mirrors(pins.slice(64), pins);
  const repeated: string[] = [];
  await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, operands, dispatch) {
        if (sql.includes('INSERT INTO semantic.outbound_link (')) repeated.push(JSON.stringify(operands));
        return dispatch();
      },
    },
    () => f.caughtUp(subject),
  );
  expect(repeated.join('')).toContain(pins[64]!);
  expect(repeated.join('')).not.toContain(pins[1]!);
  unpinned = pins[0]!;
  await mirrors([]);
  expect(await readRelationPublication(f.admin, origin)).toMatchObject({ phase: 'complete', origin_input: null });
  const restore = () => f.call('POST', `${path}:restoreDeleted`, 'owner', {});
  f.status(await restore(), 200);
  await f.caughtUp(subject);
  await mirrors(pins.slice(1));

  const takeDown = () =>
    f.call('POST', `${path}:takedown`, 'platform', {
      notice: { complaint: 'Review credit', received_at: f.clock().toISOString(), scope: '/' },
    });
  const reinstate = () => f.call('POST', `${path}:restore`, 'platform', { reason: 'Review complete' });
  f.status(await takeDown(), 200);
  expect((await disclosure())?.disclosed).toBe(false);
  await f.caughtUp(subject);
  await mirrors([]);
  f.status(await reinstate(), 200);
  f.status(await f.call('DELETE', path, 'owner'), 200);
  await f.caughtUp(subject);
  expect(await readNextRelationPublication(f.admin, partition)).toBeNull();
  await mirrors([]);
  f.status(await restore(), 200);
  await f.caughtUp(subject);
  await mirrors(pins.slice(1));
  f.status(await takeDown(), 200);
  f.status(await reinstate(), 200);
  await f.caughtUp(subject);
  await mirrors(pins.slice(1));
}, 60_000);

test('Global withdrawal drains both role filters and restores only current suppressions across the page cut', async () => {
  const property = 'schema:contributor';
  const target = await f.person();
  const create = async (type: string) => {
    const response = await f.call('POST', '/v1/subjects', 'owner', { type, labels: { en: 'Edition credit' } });
    f.status(response, 201);
    return response.body.subject.id as string;
  };
  const role = await create('skos:Concept');
  const subject = await create('bf:Instance');
  const route = routeOf(subject)!;
  const partition = partitionOf(route);
  const holder = `/v1/subjects/${subject}`;
  const response = await f.call('POST', `${holder}/candidates`, 'owner', {
    statement: {
      ...f.cited(property, target),
      qualifiers: [f.snak('schema:position', '1'), f.snak('wdt:P3831', role)],
    },
  });
  f.status(response, 201);
  const candidate = response.body.candidate as string;
  await f.accept({ subject, candidate });
  async function select(context: string, mode: 'suppress' | 'inherit' | 'replace', head: number | null = null) {
    const result = await f.call('POST', `${holder}:adopt`, context === GLOBAL_CONTEXT ? 'editor' : 'owner', {
      context,
      mode,
      target,
      property,
      key: role,
      expected_head: head,
      selection: mode === 'replace' ? [{ candidate, rank: 'normal' }] : [],
    });
    f.status(result, 200);
  }
  await select(GLOBAL_CONTEXT, 'replace');
  const contexts: string[] = [];
  for (let i = 0; i < 34; i++) {
    const result = await f.call('POST', '/v1/contexts', 'owner', { labels: { en: `Edition ${i}` } });
    f.status(result, 201);
    contexts.push(result.body.context.id as string);
  }
  contexts.sort();
  for (const context of contexts.slice(0, 33)) await select(context, 'suppress');
  // A matching local pin inherits this exact Global edge without any sparse row.
  await select(contexts[33]!, 'replace');
  const filters = ['00000000-0000-0000-0000-000000000000', role];
  async function check(visible: boolean, suppressed: string[] = []) {
    await f.caughtUp(subject);
    const params = [route, subject, property, routeOf(target), target];
    const counts = await f.admin.query(
      `SELECT 'out' AS side, filter_value::text AS filter, value::integer AS n FROM semantic.outbound_link_count
         WHERE (route,subject_id,property)=($1,$2,$3)
       UNION ALL SELECT 'in',filter_value::text,value::integer FROM semantic.inbound_link_count
         WHERE (route,subject_id,property)=($4,$5,$3)`,
      params,
    );
    const mirrors = await f.admin.query(
      `SELECT 'out' AS side, filter_value::text AS filter, context_id::text AS context, suppressed
         FROM semantic.outbound_link
         WHERE (route,subject_id,property,statement_id,target_subject_id)=($1,$2,$3,$6,$5) AND present
       UNION ALL SELECT 'in',filter_value::text,context_id::text,suppressed FROM semantic.inbound_link
         WHERE (route,subject_id,property,statement_id,source_subject_id)=($4,$5,$3,$6,$2) AND present`,
      [...params, candidate],
    );
    for (const side of ['in', 'out'])
      for (const filter of filters) {
        expect(counts.rows.filter((r) => r.side === side && r.filter === filter)).toEqual([
          { side, filter, n: Number(visible) },
        ]);
        const rows = mirrors.rows.filter((r) => r.side === side && r.filter === filter);
        expect(rows.filter((r) => !r.suppressed).map((r) => r.context)).toEqual(visible ? [GLOBAL_CONTEXT] : []);
        expect(
          rows
            .filter((r) => r.suppressed)
            .map((r) => r.context)
            .sort(),
        ).toEqual(suppressed);
      }
  }
  await check(true, contexts.slice(0, 33));
  const path = f.path({ subject, candidate });
  const key = `"${randomUUID()}"`;
  const remove = () => f.call('DELETE', path, 'owner', undefined, key);
  const restore = () => f.call('POST', `${path}:restoreDeleted`, 'owner', {});
  const disclosure = () => readCandidateDisclosure(f.admin, { subject, candidate });
  f.status(await remove(), 200);
  const denied = await disclosure();
  expect(denied?.disclosed).toBe(false);
  f.status(await remove(), 200);
  expect(await disclosure()).toEqual(denied);
  const relay = linkProjection(f.pool, contextRelationRepair(f.pool, f.routeKey));
  async function reach(phase: 'armed' | 'projected') {
    const next = (await readNextRelationPublication(f.admin, partition))!;
    const origin = { partition, epoch: next.origin_epoch, position: BigInt(next.origin_position) };
    for (let i = 0; i < 24; i++) {
      const pending = (await readRelationPublication(f.admin, origin))!;
      if (pending.phase === phase) return { origin, pending };
      await relay.run(partition);
    }
    throw new Error('Missing visibility cut');
  }
  const { origin, pending } = await reach('armed');
  const envelope = (await readCommittedProjectionEnvelope(f.admin, origin, 64, 'projector'))!;
  const source = relationPublicationSource(envelope, pending)!;
  expect(source.globalVisibility).toEqual({ action: 'withdraw', through: contexts.at(-1)! });
  expect(source.changes.map((c) => c.filter_value).sort()).toEqual(filters);
  expect(source.changes.every((c) => !c.present && !c.order_key && !c.source_type)).toBe(true);
  const minimized = {
    ...envelope,
    events: [{ ...envelope.events[0]!, type: 'com.rezics.history.minimized.v1', data: {} }],
  };
  expect(relationPublicationSource(minimized, pending)?.changes).toEqual(source.changes);
  const pause = new Error('Interrupt Global inverse');
  await expect(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _values, dispatch) {
          if (sql.includes('INSERT INTO semantic.inbound_link (')) throw pause;
          return dispatch();
        },
      },
      () => relay.run(partition),
    ),
  ).rejects.toThrow(pause.message);
  let repeated = false;
  const resumed = linkProjection(f.pool, contextRelationRepair(f.pool, f.routeKey));
  await withQueryAccounting(
    {
      connection: (dispatch) => dispatch(),
      query(sql, _values, dispatch) {
        if (sql.includes('INSERT INTO semantic.outbound_link (')) repeated = true;
        return dispatch();
      },
    },
    () => resumed.run(partition),
  );
  expect(repeated).toBe(false);
  expect((await readRelationPublication(f.admin, origin))?.phase).toBe('projected');
  // Removing a suppression while hidden emits no link delta of its own.
  await select(contexts[0]!, 'inherit', 1);
  await relay.run(partition);
  const page = (await readRelationPublication(f.admin, origin))!.repair_page as {
    through: string;
    contexts: unknown[];
  };
  expect(page.through).toBe(contexts[31]!);
  expect(page.contexts).toHaveLength(32);
  await check(false);
  expect(await readRelationPublication(f.admin, origin)).toMatchObject({ phase: 'complete', origin_input: null });
  f.status(await restore(), 200);
  expect((await disclosure())?.disclosed).toBe(true);
  await check(true, contexts.slice(1, 33));

  const hide = () =>
    f.call('POST', `${path}:takedown`, 'platform', {
      notice: { complaint: 'Edition role', received_at: f.clock().toISOString(), scope: '/' },
    });
  f.status(await hide(), 200);
  expect((await disclosure())?.disclosed).toBe(false);
  await check(false);
  f.status(await f.call('POST', `${path}:restore`, 'platform', { reason: 'Approved' }), 200);
  const restoring = await reach('projected');
  await relay.run(partition);
  expect((await readRelationPublication(f.admin, restoring.origin))?.repair_page).toBeTruthy();
  f.status(await f.call('DELETE', path, 'owner'), 200);
  await check(false);
  f.status(await restore(), 200);
  await check(true, contexts.slice(1, 33));
}, 60_000);
