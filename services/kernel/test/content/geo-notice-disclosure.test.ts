import { expect, test } from 'bun:test';
import {
  discloseNoticeCandidates,
  type GeoNoticeDisclosure,
  type NoticeCandidate,
  type NoticeDisclosureDependencies,
} from '../../src/content/notice-disclosure.ts';
import type { GeoNoticeContext } from '../../src/content/geo-notice-contract.ts';
import { newId } from '../../src/route/route.ts';

const route = 42;
const accountId = newId(route);
const sourceId = newId(route);
const subjectId = newId(99);
const noticeId = newId(route);
const now = new Date();
const context: GeoNoticeContext = {
  subscriptionId: newId(route),
  subscriptionRevision: 1,
  transition: 'entered',
  targetId: subjectId,
  targetKind: 'place',
  versionId: newId(99),
};

const candidate: NoticeCandidate = {
  notice_id: noticeId,
  kind: 'geo_subscription',
  created_at: now,
  created_at_key: now.toISOString(),
  source_id: sourceId,
  actor_id: null,
  thread_id: null,
  post_id: null,
  decision_id: null,
  report_id: null,
  geo_context: context,
  unread: true,
};

const dependencies: NoticeDisclosureDependencies = {
  pool: {} as NoticeDisclosureDependencies['pool'],
  access: {} as NoticeDisclosureDependencies['access'],
  tokens: { current: 1, keys: new Map() },
  routeKey: new Uint8Array(32),
  clock: () => now,
  actor: { kind: 'account', accountId, clientId: 'client', scopes: [], requestedBy: null, authnEpoch: 1 },
  deadline: Date.now() + 10_000,
};

test('geo notice projection admits only the current target and keeps private context off the wire', async () => {
  let disclosed = true;
  const geoNoticeDisclosure: GeoNoticeDisclosure = async (actor, source, deadline, value) => {
    expect(actor).toEqual(dependencies.actor);
    expect(source).toBe(sourceId);
    expect(deadline).toBe(dependencies.deadline);
    expect(value).toEqual(context);
    return disclosed ? { transition: 'entered', target: { kind: 'subject', id: subjectId } } : null;
  };
  const read = (candidate: NoticeCandidate) =>
    discloseNoticeCandidates({ ...dependencies, geoNoticeDisclosure }, accountId, [candidate]);
  const visible = (await read(candidate)).get(noticeId);
  expect(visible).toMatchObject({
    actorId: null,
    target: { state: 'available', subjectId },
    open: { kind: 'subject', subjectId },
  });
  expect(JSON.stringify(visible)).not.toContain(context.subscriptionId);
  expect(JSON.stringify(visible)).not.toContain(context.versionId);
  expect((await read({ ...candidate, geo_context: { ...context, coordinates: [40, 60] } })).size).toBe(0);
  expect((await read({ ...candidate, source_id: newId(99) })).size).toBe(0);
  disclosed = false;
  expect((await read(candidate)).size).toBe(0);
});
