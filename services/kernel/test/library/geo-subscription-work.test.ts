import { expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import type { CloudEvent } from '../../src/events/log.ts';
import { GEO_SUBSCRIPTION_SOURCE_CHANGED } from '../../src/library/geo-subscription-events.ts';
import {
  createGeoSubscriptionWorkEffects,
  GEO_SUBSCRIPTION_WORK_PAGE_SIZE,
  runGeoSubscriptionWorkPage,
} from '../../src/library/geo-subscription-work.ts';
import type { WorkIntent } from '../../src/work/client.ts';

const target = '99999999-1111-7222-8333-0023456789ab';
const account = 'aaaaaaaa-1111-7222-8333-0023456789ab';
const eventId = 'cccccccc-1111-7222-8333-1100456789ab';
const time = '2026-12-02T05:00:00.000231Z';

function sourceEvent(changes: Partial<CloudEvent> = {}): CloudEvent {
  return {
    specversion: '1.0',
    id: eventId,
    source: 'urn:rezics:log:2.4',
    type: GEO_SUBSCRIPTION_SOURCE_CHANGED,
    time,
    subject: target,
    datacontenttype: 'application/json',
    sequence: '0000000000000000007',
    data: { kind: 'place', targetId: target },
    ...changes,
  };
}

function nativeOutbox(result: Record<string, unknown>, adopted = false) {
  const queries: unknown[][] = [];
  const tx = {
    async query(sql: string, parameters: unknown[]) {
      queries.push(parameters);
      return { rows: sql.includes('FROM community.publication') ? (adopted ? [{ adopted }] : []) : [result] };
    },
  } as unknown as PoolClient;
  return { tx, queries };
}

const present = { event_seq: 2, event_count: 3, payload_state: 'present', exact: true };

test('native source admission repeats one workflow after a lost acknowledgement and retains the exact event index', async () => {
  const { tx, queries } = nativeOutbox(present);
  const attempts: WorkIntent[] = [];
  const [source] = createGeoSubscriptionWorkEffects(async (connection, intent) => {
    expect(connection).toBe(tx);
    attempts.push(intent);
    if (attempts.length === 1) throw new Error('Lost admission acknowledgement');
  });
  const event = sourceEvent({
    data: { kind: 'place', targetId: target, beforeVersionId: null, afterVersionId: target },
  });
  await expect(source!.admit(tx, event)).rejects.toThrow('Lost admission acknowledgement');
  await source!.admit(tx, event);
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toEqual(attempts[1]);
  expect(attempts[0]?.workflowId).toBe('geo-subscription:source:2.4.7.2:start');
  expect(queries[0]).toEqual([2, 4, '7', eventId, event.type, target, event.data, time]);
  expect(attempts[0]?.arguments).toEqual([
    {
      after: null,
      kind: 'place',
      targetId: target,
      beforeVersionId: null,
      afterVersionId: target,
      source: { partition: 2, epoch: 4, position: '7', eventIndex: 2, eventId, recordedAt: time },
    },
  ]);
});

test('source admission requires the exact original and stops when History minimized the event', async () => {
  const wrong = nativeOutbox({ ...present, exact: false });
  const minimized = nativeOutbox({ ...present, payload_state: 'minimized', exact: false });
  let admitted = 0;
  const [source] = createGeoSubscriptionWorkEffects(async () => {
    admitted++;
  });
  await expect(source!.admit(wrong.tx, sourceEvent({ subject: account }))).rejects.toThrow('identity mismatch');
  await expect(
    source!.admit(wrong.tx, sourceEvent({ data: { kind: 'place', targetId: target, beforeVersionId: null } })),
  ).rejects.toThrow();
  expect(wrong.queries).toHaveLength(0);
  await expect(source!.admit(wrong.tx, sourceEvent())).rejects.toThrow('native outbox fact');
  await source!.admit(minimized.tx, sourceEvent());
  expect(admitted).toBe(0);
});

test('source Work checks one bounded page at a time and rejects a stalled continuation', async () => {
  const deadline = 1750000000000;
  const start = {
    kind: 'place',
    targetId: target,
    source: { partition: 2, epoch: 4, position: '7', eventIndex: 2, eventId, recordedAt: time },
    after: null,
  } as const;
  const seen: (string | null)[] = [];
  const ports = {
    async sourcePage(input: { targetId: string; after: string | null }, bounds: unknown) {
      expect(input.targetId).toBe(target);
      expect(bounds).toEqual({ limit: GEO_SUBSCRIPTION_WORK_PAGE_SIZE, deadline });
      seen.push(input.after);
      return input.after === null ? 'page-2' : null;
    },
  };
  const next = await runGeoSubscriptionWorkPage(ports, start, deadline);
  expect(next).toEqual({ ...start, after: 'page-2' });
  expect(seen).toEqual([null]);
  expect(await runGeoSubscriptionWorkPage(ports, next!, deadline)).toBeNull();
  expect(seen).toEqual([null, 'page-2']);
  await expect(runGeoSubscriptionWorkPage({ sourcePage: async () => 'page-2' }, next!, deadline)).rejects.toThrow(
    'invalid continuation',
  );
});

test('Work publication proves the Realm adoption and schedules the Work Subject with its exact publication ID', async () => {
  const realmId = target;
  const subjectId = 'dddddddd-1111-7222-8333-0024456789ab';
  const publicationId = 'eeeeeeee-1111-7222-8333-0023456789ab';
  const event = sourceEvent({
    type: 'com.rezics.community.publication.adopted.v1',
    subject: realmId,
    data: {
      realmId,
      subjectId,
      publicationId,
      verdict: 'adopt',
      predecessor: null,
      subjectRevisionId: null,
      publishedAt: '2026-12-02 05:00:00.000231+00',
    },
  });
  const { tx, queries } = nativeOutbox(present, true);
  const missing = nativeOutbox(present);
  const intents: WorkIntent[] = [];
  const [, publication] = createGeoSubscriptionWorkEffects(async (connection, intent) => {
    expect(connection).toBe(tx);
    intents.push(intent);
  });
  await publication!.admit(missing.tx, event);
  expect(intents).toHaveLength(0);
  await publication!.admit(tx, event);
  expect(queries[1]).toEqual([35, publicationId, realmId, subjectId]);
  expect(publication!.types).toEqual(['com.rezics.community.publication.adopted.v1']);
  expect(intents[0]?.workflowId).toBe('geo-subscription:source:2.4.7.2:start');
  expect(intents[0]?.arguments).toEqual([
    {
      after: null,
      kind: 'activity',
      targetId: subjectId,
      realmId,
      beforeVersionId: null,
      afterVersionId: publicationId,
      source: { partition: 2, epoch: 4, position: '7', eventIndex: 2, eventId, recordedAt: time },
    },
  ]);
});
