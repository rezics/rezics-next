import { afterAll, beforeAll, expect, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import {
  projectSubjectOffer,
  advanceSubjectOfferBootstrap,
  advanceSubjectOfferWork,
} from '../../src/commerce/subject-offer-work.ts';
import type { SubjectOffersPage } from '../../src/commerce/model.ts';
import { seedGovernanceAuthority, seedResourceDenial } from '../content/support/disclosure-fixtures.ts';
import { createNativeContentSystem, type NativeContentSystem } from '../content/support/native-system.ts';
import { value } from '../content/support/edition-fixture.ts';
import { createSaleKernel, createSaleSource, type SaleRequests } from './support/edition-sale-source.ts';
import { subjectOfferRelay } from './support/subject-offer-effects.ts';

let native: NativeContentSystem;
let wire: SaleRequests;
let subject: string;
let offer: { id: string; revision: number };

const path = () => `/v1/subjects/${subject}/offers`;
const project = () => projectSubjectOffer(native.database.pool, offer.id, Date.now() + 20_000);

beforeAll(async () => {
  native = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
  wire = (await createSaleKernel(native)).wire;
  const account = native.actors.author.actor.accountId;
  await seedGovernanceAuthority(native.database.pool, 0, PLATFORM_RESOURCE.id, account, ['exposure:open']);
  await seedGovernanceAuthority(native.database.pool, 0, GLOBAL_CONTEXT, account, ['offer:create', 'moderation:hide']);
  for (const group of ['selling', 'purchases'])
    await value(wire(`/v1/platform/exposure/${group}:open`, 'POST', {}), 200);
  const source = await createSaleSource(wire, 'published');
  subject = source.subjectId;
  const edition = await source.publish();
  const created = await value<{ offer: typeof offer }>(
    wire('/v1/offers', 'POST', {
      contentEditionId: edition,
      title: 'Current public terms',
      currency: 'usd',
      unitAmountMinor: 1200,
      taxCode: 'txcd_10302000',
    }),
    201,
  );
  // Mutation views deliberately omit revision; the ordinary public offer read supplies it.
  offer = (await value<{ offer: typeof offer }>(wire(`/v1/offers/${created.offer.id}`), 200)).offer;
}, 120_000);
afterAll(async () => {
  await native?.close();
});

test('Bounded real subject-to-offer discovery with current positive confirmation', async () => {
  const pool = native.database.pool;
  // No projection does not claim complete absence, even with actual native Subject authority.
  expect(await value<SubjectOffersPage>(wire(path(), 'GET', undefined, null), 200)).toEqual({
    offers: [],
    next: null,
    projectionState: 'preparing',
  });
  const home = partitionOf(routeOf(offer.id)!);
  const relay = subjectOfferRelay(pool);
  await relay(home);
  await pool.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]);
  try {
    await expect(advanceSubjectOfferWork(pool)).rejects.toMatchObject({ reason: 'fenced' });
  } finally {
    await pool.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [home]);
  }
  const retry = await pool.query(
    `UPDATE commerce.subject_offer_work SET next_run=statement_timestamp()
     WHERE partition_no=$1 AND source_id=$2 AND identity_epoch=0 RETURNING wait_step,lease`,
    [home, offer.id],
  );
  expect(retry.rows).toEqual([{ wait_step: 1, lease: null }]);
  expect(await advanceSubjectOfferWork(pool)).toBe(true);
  const listed = await value<SubjectOffersPage>(wire(path(), 'GET', undefined, null), 200);
  expect(listed.projectionState).toBe('preparing');
  expect(listed.offers).toHaveLength(1);
  expect(Object.keys(listed.offers[0]!).sort()).toEqual([
    'contentEdition',
    'currency',
    'id',
    'moneyUnit',
    'revision',
    'targetSubjectId',
    'taxBehavior',
    'title',
    'unitAmountMinor',
  ]);
  expect(listed.offers[0]).toMatchObject({
    id: offer.id,
    revision: offer.revision,
    title: 'Current public terms',
    unitAmountMinor: 1200,
  });
  expect(listed.offers[0]!.contentEdition?.source).toEqual({ licence: 'CC0-1.0' });
  expect(JSON.stringify(listed)).not.toContain('postId');
  await project(); // duplicate projection keeps one reference
  expect((await wire(path(), 'GET', undefined, null)).headers.get('cache-control')).toBe('private, no-store');
  expect((await value<SubjectOffersPage>(wire(path()), 200)).offers.map((item) => item.id)).toEqual([offer.id]);

  const first = await value<SubjectOffersPage>(wire(`${path()}?limit=1`, 'GET', undefined, null), 200);
  expect(first.next).not.toBeNull();
  expect(
    (
      await value<SubjectOffersPage>(
        wire(`${path()}?limit=1&cursor=${encodeURIComponent(first.next!)}`, 'GET', undefined, null),
        200,
      )
    ).offers,
  ).toEqual([]);
  expect((await wire(`${path()}?cursor=forged`, 'GET', undefined, null)).status).toBe(400);
  expect((await wire(`${path()}?limit=21`, 'GET', undefined, null)).status).toBe(422);
  expect(
    (await wire(`${path()}?buyerAccountId=${native.actors.author.actor.accountId}`, 'GET', undefined, null)).status,
  ).toBe(422);

  // Named signed-in denial remains a denial even though the anonymous floor is positive.
  await seedResourceDenial(pool, routeOf(subject)!, subject, native.actors.other.actor.accountId, ['subject:read']);
  expect((await wire(path(), 'GET', undefined, native.actors.other.bearer)).status).toBe(404);
  expect((await value<SubjectOffersPage>(wire(path(), 'GET', undefined, null), 200)).offers).toHaveLength(1);

  await pool.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [home]);
  try {
    const unavailable = await wire(path(), 'GET', undefined, null);
    // Colocated Subject/directory authority may itself be unavailable; it cannot fabricate ready empty.
    if (unavailable.status === 200)
      expect(await unavailable.json()).toMatchObject({ offers: [], projectionState: 'preparing' });
    else expect(unavailable.status).toBe(503);
  } finally {
    await pool.query("UPDATE core.partition SET write_state='active' WHERE partition_no=$1", [home]);
  }

  await value(wire(`/v1/offers/${offer.id}:delist`, 'POST', { expectedRevision: 1 }), 200);
  // A stale listed reference is rejected before outbox delivery; rejects still advance raw cursor.
  const stale = await value<SubjectOffersPage>(wire(`${path()}?limit=1`, 'GET', undefined, null), 200);
  expect(stale.offers).toEqual([]);
  expect(stale.next).not.toBeNull();
  await relay(home);
  expect(await advanceSubjectOfferWork(pool)).toBe(true);
  expect((await value<SubjectOffersPage>(wire(path(), 'GET', undefined, null), 200)).offers).toEqual([]);

  // The default native recovery caller advances one bounded source page with a scalar CAS frontier.
  await advanceSubjectOfferBootstrap(pool, Date.now() + 20_000);
  const state = await pool.query('SELECT frontier,version FROM commerce.subject_offer_bootstrap WHERE partition_no=0');
  expect(BigInt(state.rows[0].version)).toBeGreaterThan(1n);
  expect(typeof state.rows[0].frontier).toBe('string');
  await value(wire(`/v1/subjects/${subject}:hide`, 'POST', { reason: 'Hide native offer subject' }), 200);
  expect((await wire(path(), 'GET', undefined, null)).status).toBe(404);
}, 120_000);
