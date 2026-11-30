import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { GrantDeniedError } from '../../src/access/grant-commands.ts';
import { readNativeAccessTime } from '../../src/access/native-time.ts';
import { releaseOperationalTime } from '../../src/command/command.ts';
import { checkout } from '../../src/commerce/checkout.ts';
import { createCommerceCommands, OfferRevisionConflictError } from '../../src/commerce/commands.ts';
import { createStripePort } from '../../src/commerce/stripe.ts';
import { readOrder, readOrderEntitlement, readOrderTransactions } from '../../src/commerce/store.ts';
import { createWorkBuyoutDeliveryGuard } from '../../src/commerce/work-buyout-delivery.ts';
import type { WorkBuyoutTerms, WorkReleaseBinding } from '../../src/commerce/work-buyout.ts';
import { createNativeWorkProgrammeReader } from '../../src/commerce/work-programme-assignment.ts';
import { deadlineFor, withRequestDeadline } from '../../src/request/deadline.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { seedGovernanceAuthority } from '../content/support/disclosure-fixtures.ts';
import { hostedChaptersFixture } from '../content/support/hosted-chapters-fixture.ts';
import { startFakeStripe } from './support/fake-stripe.ts';

test('an admitted private serial checkout settles once, covers a later assignment and loses access on refund', async () => {
  const fixture = await hostedChaptersFixture();
  const fake = startFakeStripe();
  try {
    const { native, catalogueId } = fixture;
    const { pool, system, author } = native;
    const authContext = { pool, deadline: deadlineFor(120_000) };
    const [seller, buyer, ordinary] = await Promise.all([
      system.access.authenticate(author.bearer, authContext),
      system.access.authenticate(system.actors.other.bearer, authContext),
      system.access.authenticate(system.actors.moderator.bearer, authContext),
    ]);
    const { subject } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Private serial pre-order' },
    });
    const workId: string = subject.id;
    const workRoute = routeOf(workId)!;
    const terms: WorkBuyoutTerms = {
      kind: 'work-buyout-v1',
      workId,
      programmeId: newId(workRoute),
      phase: 'early-access',
      delivery: 'current-and-future-eligible-releases',
    };
    const completeTerms = { ...terms, phase: 'complete' as const };
    const sellerAccountId = seller.accountId;
    const configuration = { pool, access: system.access, clock: () => new Date() };
    const commands = createCommerceCommands({
      ...configuration,
      privateWorkBuyout: {
        routeKey: system.routeKey,
        programmes: [terms, completeTerms].map((terms) => ({ sellerAccountId, terms })),
      },
    });
    const disabled = createCommerceCommands(configuration);
    const stripe = createStripePort({
      apiKey: 'sk_test_work_preorder',
      managedPayments: false,
      host: '127.0.0.1',
      port: fake.port,
      protocol: 'http',
      clock: configuration.clock,
    });
    const checkoutDependencies = {
      pool,
      commands,
      stripe,
      successUrl: 'https://web.example.test/orders/{ORDER_ID}',
      cancelUrl: 'https://web.example.test/orders/{ORDER_ID}',
    };
    const offerInput = {
      title: 'Early Access',
      currency: 'usd',
      unitAmountMinor: 1200,
      taxCode: 'txcd_10302000',
      workBuyout: terms,
    };
    const key = () => crypto.randomUUID();
    const write = <T>(run: () => T) => withRequestDeadline(deadlineFor(30_000), run);
    const createOffer = () => write(() => commands.createOffer(seller, offerInput, key()));
    await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, sellerAccountId, ['offer:create']);
    await expect(createOffer()).rejects.toBeInstanceOf(GrantDeniedError);
    await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, sellerAccountId, ['gate:selling']);
    const offer = (await createOffer()).value;
    await expect(commands.quoteWorkOffer(buyer, offer.id)).rejects.toBeInstanceOf(GrantDeniedError);
    expect((await native.call('GET', `/v1/offers/${offer.id}`, undefined, { anonymous: true })).status).toBe(403);
    await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, buyer.accountId, ['gate:purchases']);
    await expect(commands.quoteWorkOffer(ordinary, offer.id)).rejects.toBeInstanceOf(GrantDeniedError);
    expect((await native.call('GET', `/v1/offers/${offer.id}`, undefined, { other: true })).status).toBe(404);
    const quote = await commands.quoteWorkOffer(buyer, offer.id);
    await seedGovernanceAuthority(pool, routeOf(offer.id)!, offer.id, buyer.accountId, ['order:create']);
    expect(quote).toMatchObject({
      id: offer.id,
      revision: 1,
      workBuyout: terms,
      unitAmountMinor: 1200,
      currency: 'usd',
    });
    await expect(write(() => disabled.createOrder(buyer, quote.id, quote.revision, key()))).rejects.toBeInstanceOf(
      GrantDeniedError,
    );
    await expect(write(() => commands.createOrder(buyer, quote.id, quote.revision + 1, key()))).rejects.toBeInstanceOf(
      OfferRevisionConflictError,
    );

    async function chapter(label: string, language: string): Promise<WorkReleaseBinding> {
      const target = fixture.target(await native.thread('draft', fromPlainText(label)));
      return {
        workId,
        programmeId: terms.programmeId,
        catalogueId,
        publicationRevisionId: newId(routeOf(catalogueId)!),
        occurrenceId: fixture.newOccurrenceId(),
        targetPostId: target.postId,
        targetRevisionId: target.revisionId,
        targetSha256: target.sha256,
      };
    }
    async function provisionAssignment(binding: WorkReleaseBinding, language: string) {
      const authority = newId(workRoute);
      const operands = [
        workRoute,
        workId,
        terms.programmeId,
        catalogueId,
        binding.publicationRevisionId,
        binding.occurrenceId,
        language,
        binding.targetPostId,
        binding.targetRevisionId,
        binding.targetSha256,
      ];
      // Only commercial release rights are provisioned. Native checkout is the sole source of the buyer grant.
      await pool.query(
        `INSERT INTO commerce.work_programme_publisher_authority
          (route,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
           target_post_id,target_revision_id,target_sha256,authority_id,state,revision)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'authorized',1)`,
        [...operands, authority],
      );
      await pool.query(
        `INSERT INTO commerce.work_programme_assignment
          (route,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
           target_post_id,target_revision_id,target_sha256,assignment_id,state,revision,
           publisher_authority_id,publisher_authority_revision)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'eligible',1,$12,1)`,
        [...operands, newId(workRoute), authority],
      );
    }
    const prepareDelivery = createWorkBuyoutDeliveryGuard(pool, createNativeWorkProgrammeReader(pool));
    async function admission(binding: WorkReleaseBinding, bodyLanguage: string) {
      const context = { pool, deadline: deadlineFor(8_000) };
      const time = await readNativeAccessTime(context);
      try {
        return (
          (await (await prepareDelivery(buyer, { binding, bodyLanguage }, { ...context, time }))?.recheck()) ?? false
        );
      } finally {
        releaseOperationalTime(time);
      }
    }
    const first = await chapter('Serial opening', 'en');
    await provisionAssignment(first, 'en');
    const orderKey = key();
    const purchase = () => checkout(checkoutDependencies, buyer, quote.id, quote.revision, orderKey);
    const order = await purchase();
    if (!order.checkoutSessionId) throw new Error('Native checkout did not bind a fake session');
    const session = order.checkoutSessionId;
    const route = routeOf(order.id)!;
    expect(order).toMatchObject({
      settlement: 'pending',
      offerId: quote.id,
      offerRevision: quote.revision,
      workBuyout: terms,
      currency: quote.currency,
      unitAmountMinor: quote.unitAmountMinor,
      moneyUnit: quote.moneyUnit,
    });
    expect(await readOrderEntitlement(pool, route, order.id)).toBeNull();
    expect(await admission(first, 'en')).toBe(false);
    await expect(checkout(checkoutDependencies, buyer, quote.id, quote.revision, key())).rejects.toMatchObject({
      code: 'acquisition_pending',
    });

    fake.pay(session);
    const paid = await stripe.readCheckout(session);
    await expect(commands.applyCheckoutSnapshot(structuredClone(paid), key())).resolves.toEqual({ changed: false });
    const paymentKey = key();
    expect(await commands.applyCheckoutSnapshot(paid, paymentKey)).toMatchObject({ changed: true, replayed: false });
    expect(await commands.applyCheckoutSnapshot(paid, paymentKey)).toMatchObject({ changed: true, replayed: true });
    expect(await commands.applyCheckoutSnapshot(paid, key())).toEqual({ changed: false });
    const replay = await purchase();
    expect(replay).toMatchObject({ id: order.id, settlement: 'paid', checkoutSessionId: session });
    const entitlement = await readOrderEntitlement(pool, route, order.id);
    expect(entitlement).toMatchObject({
      accountId: buyer.accountId,
      orderId: order.id,
      workBuyout: terms,
      revision: 1,
      revokedAt: null,
    });
    expect((await readOrderTransactions(pool, route, order.id)).map(({ kind }) => kind)).toEqual(['charge']);
    expect(await admission(first, 'en')).toBe(true);

    const later = await chapter('Later serial chapter', 'ja');
    expect(await admission(later, 'ja')).toBe(false);
    await provisionAssignment(later, 'ja');
    expect(await admission(later, 'ja')).toBe(true);
    expect(await admission(later, 'en')).toBe(false);
    expect(await readOrderEntitlement(pool, route, order.id)).toEqual(entitlement);
    expect((await native.call('GET', `/v1/posts/${later.targetPostId}`, undefined, { other: true })).status).toBe(404);

    const complete = (
      await write(() =>
        commands.createOffer(
          seller,
          {
            ...offerInput,
            unitAmountMinor: 1800,
            workBuyout: completeTerms,
          },
          key(),
        ),
      )
    ).value;
    await seedGovernanceAuthority(pool, routeOf(complete.id)!, complete.id, buyer.accountId, ['order:create']);
    await expect(checkout(checkoutDependencies, buyer, complete.id, complete.revision, key())).rejects.toMatchObject({
      code: 'benefit_already_owned',
    });
    fake.refundRemaining(session, 'remaining');
    expect(await commands.applyCheckoutSnapshot(await stripe.readCheckout(session), key())).toMatchObject({
      changed: true,
    });
    expect(await readOrder(pool, route, order.id)).toMatchObject({
      settlement: 'paid',
      unitAmountMinor: 1200,
      workBuyout: terms,
    });
    expect(await readOrderEntitlement(pool, route, order.id)).toMatchObject({
      id: entitlement?.id,
      revision: 2,
      revokedAt: expect.any(String),
      revokeReason: 'refund',
    });
    expect(await admission(first, 'en')).toBe(false);
    expect(await admission(later, 'ja')).toBe(false);
  } finally {
    fake.stop();
    await fixture.close();
  }
}, 180_000);
