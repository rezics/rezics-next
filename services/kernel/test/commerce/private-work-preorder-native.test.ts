import { claimCheckout, refreshCheckout } from './support/checkout-refresh.ts';
import { expect, test } from 'bun:test';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { GrantDeniedError } from '../../src/access/grant-commands.ts';
import { readNativeAccessTime } from '../../src/access/native-time.ts';
import { releaseOperationalTime } from '../../src/command/command.ts';
import { checkout } from '../../src/commerce/checkout.ts';
import { createCommerceCommands, OfferRevisionConflictError } from '../../src/commerce/commands.ts';
import { createPrepaidAuthorSupportReader } from '../../src/commerce/prepaid-author-support-read.ts';
import { createPrivateWorkReader } from '../../src/commerce/private-work-reading.ts';
import { createPrivateWorkUpgradeEvidenceReader } from '../../src/commerce/private-work-upgrade-evidence.ts';
import { createStripePort } from '../../src/commerce/stripe.ts';
import {
  readOrder,
  readOrderEntitlement,
  readOrderFirstPaid,
  readOrderPaidDisposition,
  readOrderTransactions,
} from '../../src/commerce/store.ts';
import { readCurrentWorkBuyout } from '../../src/commerce/work-buyout-buyer.ts';
import { createWorkBuyoutDeliveryGuard } from '../../src/commerce/work-buyout-delivery.ts';
import type { WorkBuyoutTerms, WorkReleaseBinding } from '../../src/commerce/work-buyout.ts';
import { createNativeWorkProgrammeReader } from '../../src/commerce/work-programme-assignment.ts';
import { threadTarget } from '../../src/content/commands.ts';
import {
  prepareProtectedWorkReleaseSource,
  type ProtectedWorkReleaseSource,
} from '../../src/content/protected-work-release-source.ts';
import { observeRevisionDisclosureSource } from '../../src/content/revision-disclosure-source.ts';
import { withConnection } from '../../src/database/pool.ts';
import { deadlineFor, withRequestDeadline } from '../../src/request/deadline.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { seedGovernanceAuthority } from '../content/support/disclosure-fixtures.ts';
import { hostedChaptersFixture } from '../content/support/hosted-chapters-fixture.ts';
import { startFakeStripe } from './support/fake-stripe.ts';

test('an admitted private serial checkout settles once, reads protected chapter bytes and loses access on refund', async () => {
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
    const creditTerms = { ...terms, programmeId: newId(workRoute) };
    const sellerAccountId = seller.accountId;
    const configuration = { pool, access: system.access, clock: () => new Date() };
    let providerTime: Date | undefined;
    const stripe = createStripePort({
      apiKey: 'sk_test_work_preorder',
      managedPayments: false,
      host: '127.0.0.1',
      port: fake.port,
      protocol: 'http',
      clock: () => providerTime ?? configuration.clock(),
    });
    const commands = createCommerceCommands({
      ...configuration,
      privateWorkBuyout: {
        routeKey: system.routeKey,
        programmes: [
          { sellerAccountId, terms },
          { sellerAccountId, terms: completeTerms },
          { sellerAccountId, terms: creditTerms, creditFundedNoSeparateTax: true },
        ],
      },
      readWorkUpgradeEvidence: createPrivateWorkUpgradeEvidenceReader(
        { ...configuration, tokens: system.tokenKeys },
        stripe,
      ),
    });
    const disabled = createCommerceCommands(configuration);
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
    await expect(commands.quoteWorkOffer(buyer, offer.id)).rejects.toBeInstanceOf(GrantDeniedError);
    await seedGovernanceAuthority(pool, routeOf(offer.id)!, offer.id, buyer.accountId, ['offer:read', 'order:create']);
    const quote = await commands.quoteWorkOffer(buyer, offer.id);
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

    type Chapter = WorkReleaseBinding & { threadId: string; body: ReturnType<typeof fromPlainText> };
    async function chapter(label: string): Promise<Chapter> {
      const body = fromPlainText(label);
      const target = fixture.target(await native.thread('draft', body));
      return {
        workId,
        programmeId: terms.programmeId,
        catalogueId,
        threadId: target.threadId,
        body,
        publicationRevisionId: newId(routeOf(catalogueId)!),
        occurrenceId: fixture.newOccurrenceId(),
        targetPostId: target.postId,
        targetRevisionId: target.revisionId,
        targetSha256: target.sha256,
      };
    }
    async function provisionAssignment(binding: WorkReleaseBinding, language: string) {
      const publisherAuthorityId = newId(workRoute);
      const assignmentId = newId(workRoute);
      const operands = [
        workRoute,
        binding.workId,
        binding.programmeId,
        binding.catalogueId,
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
        [...operands, publisherAuthorityId],
      );
      await pool.query(
        `INSERT INTO commerce.work_programme_assignment
          (route,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
           target_post_id,target_revision_id,target_sha256,assignment_id,state,revision,
           publisher_authority_id,publisher_authority_revision)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'eligible',1,$12,1)`,
        [...operands, assignmentId, publisherAuthorityId],
      );
      return { assignmentId, publisherAuthorityId };
    }
    async function publishProtected(chapter: WorkReleaseBinding & { threadId: string }, language: string) {
      const { targetPostId: postId, targetRevisionId: revisionId, targetSha256: sha256, threadId } = chapter;
      const sourceRoute = routeOf(postId)!;
      const catalogueRoute = routeOf(chapter.catalogueId)!;
      const consentId = newId(sourceRoute);
      // Provision owner-only placement and source consent for the native opening. Commerce still owns buyer creation.
      const identity = [
        workId,
        terms.programmeId,
        catalogueId,
        chapter.publicationRevisionId,
        chapter.occurrenceId,
        language,
      ];
      await withConnection(pool, async (client) => {
        const source = await observeRevisionDisclosureSource(client, { threadId, postId, revisionId, sha256 });
        if (!source) throw new Error('Fixture failed to create a native private opening');
        const incarnation = source.incarnation;
        await client.query(
          `INSERT INTO content.protected_work_release_source_consent
           (route,consent_id,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
            thread_id,post_id,revision_id,body_sha256,source_post_transaction_id,source_thread_transaction_id,
            source_post_security_revision,source_thread_security_revision,state,consent_revision)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,decode($12,'hex'),$13,$14,$15,$16,'issued',1)`,
          [
            sourceRoute,
            consentId,
            ...identity,
            threadId,
            postId,
            revisionId,
            sha256,
            incarnation.postTransactionId,
            incarnation.threadTransactionId,
            incarnation.postSecurityRevision,
            incarnation.threadSecurityRevision,
          ],
        );
      });
      await pool.query(
        `INSERT INTO content.protected_work_placement
          (route,work_id,programme_id,catalogue_id,publication_revision_id,occurrence_id,body_language,
           thread_id,post_id,revision_id,body_sha256)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,decode($11,'hex'))`,
        [catalogueRoute, ...identity, threadId, postId, revisionId, sha256],
      );
      return consentId;
    }
    const readProtected = createPrivateWorkReader({ ...configuration, tokens: system.tokenKeys });
    const read = (binding: WorkReleaseBinding, bodyLanguage: string, actor = buyer) =>
      readProtected(
        {
          catalogueId,
          publicationRevisionId: binding.publicationRevisionId,
          occurrenceId: binding.occurrenceId,
          bodyLanguage,
        },
        { actor, deadline: deadlineFor(12_000) },
      );
    function expectChapter(result: Awaited<ReturnType<typeof read>>, binding: Chapter, bodyLanguage: string) {
      expect(result).toMatchObject({
        revisionId: binding.targetRevisionId,
        sha256: binding.targetSha256,
        bodyLanguage,
      });
      expect(Buffer.from(result!.canonicalBytes, 'base64').toString('utf8')).toBe(serializeDocument(binding.body));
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
    const first = await chapter('Serial opening');
    await provisionAssignment(first, 'en');
    await publishProtected(first, 'en');
    expect(await read(first, 'en')).toBeNull();
    const orderKey = key();
    const purchase = () => checkout(checkoutDependencies, buyer, quote.id, quote.revision, orderKey);
    const order = await purchase();
    if (!order.checkoutSessionId) throw new Error('Native checkout did not bind a fake session');
    const session = order.checkoutSessionId;
    const route = routeOf(order.id)!;
    const firstPaidBinding = {
      orderId: order.id,
      buyerAccountId: buyer.accountId,
      creatorAccountId: sellerAccountId,
      offerId: quote.id,
      offerRevision: quote.revision,
    };
    const readFirstPaid = () => readOrderFirstPaid(pool, firstPaidBinding);
    const readPaidDisposition = () => readOrderPaidDisposition(pool, firstPaidBinding);
    expect(order).toMatchObject({
      settlement: 'pending',
      offerId: quote.id,
      offerRevision: quote.revision,
      workBuyout: terms,
      currency: quote.currency,
      unitAmountMinor: quote.unitAmountMinor,
      moneyUnit: quote.moneyUnit,
    });
    expect(await readFirstPaid()).toBeNull();
    expect(await readOrderEntitlement(pool, route, order.id)).toBeNull();
    expect(await admission(first, 'en')).toBe(false);
    expect(await read(first, 'en')).toBeNull();
    await expect(checkout(checkoutDependencies, buyer, quote.id, quote.revision, key())).rejects.toMatchObject({
      code: 'acquisition_pending',
    });

    fake.pay(session);
    await expect(
      disabled.beginCheckoutRefresh({ orderId: order.id, sessionId: session, workflowId: key() }),
    ).rejects.toBeInstanceOf(GrantDeniedError);
    const payment = await claimCheckout(commands, order.id, session, key());
    providerTime = configuration.clock();
    const paid = await stripe.readCheckout(session);
    await expect(commands.applyClaimedCheckoutSnapshot(structuredClone(paid), payment)).resolves.toEqual({
      changed: false,
    });
    expect(await readFirstPaid()).toBeNull();
    const settlement = await commands.applyClaimedCheckoutSnapshot(paid, payment);
    expect(settlement).toMatchObject({ changed: true, replayed: false });
    if (!settlement.changed) throw new Error('Expected the original paid settlement command receipt');
    const firstPaid = { firstPaidAt: paid.observedAt, transactionId: settlement.transactionId };
    expect(await readFirstPaid()).toEqual(firstPaid);
    const confirmed = { ...firstPaid, disposition: { state: 'confirmed' as const, observedAt: paid.observedAt } };
    expect(await readPaidDisposition()).toEqual(confirmed);
    const supportContext = { pool, deadline: deadlineFor(8_000) };
    const supportTime = await readNativeAccessTime(supportContext);
    const readPrepaidSupport = createPrepaidAuthorSupportReader(pool, async () => {
      throw new Error('A paid Work order cannot have admitted prepaid support terms');
    });
    try {
      await expect(
        readPrepaidSupport({
          orderId: order.id,
          buyerAccountId: buyer.accountId,
          sellerAccountId,
          beneficiaryAccountId: sellerAccountId,
          targetSubjectId: workId,
          offerId: quote.id,
          offerRevision: quote.revision,
          time: supportTime,
          deadline: supportContext.deadline,
        }),
      ).resolves.toEqual({ state: 'inactive' });
    } finally {
      releaseOperationalTime(supportTime);
    }
    expect(await commands.applyClaimedCheckoutSnapshot(paid, payment)).toMatchObject({ changed: true, replayed: true });
    expect(await refreshCheckout(commands, order, stripe, key())).toEqual({ changed: false });
    // A paid order from before the disposition migration already has its immutable first-paid witness.
    await pool.query(
      'UPDATE commerce.purchase_order SET paid_disposition=NULL, paid_disposition_at=NULL WHERE (route,order_id)=($1,$2)',
      [route, order.id],
    );
    expect(await readPaidDisposition()).toEqual({ ...firstPaid, disposition: null });
    expect(await refreshCheckout(commands, order, stripe, key())).toMatchObject({ changed: true });
    expect(await readPaidDisposition()).toEqual(confirmed);
    expect(await refreshCheckout(commands, order, stripe, key())).toEqual({ changed: false });
    providerTime = undefined;
    const replay = await purchase();
    expect(replay).toMatchObject({ id: order.id, settlement: 'paid', checkoutSessionId: session });
    expect(await readFirstPaid()).toEqual(firstPaid);
    expect(await readOrderFirstPaid(pool, { ...firstPaidBinding, offerRevision: quote.revision + 1 })).toBeNull();
    const entitlement = await readOrderEntitlement(pool, route, order.id);
    if (!entitlement) throw new Error('Paid Work order did not produce its native entitlement');
    expect(entitlement).toMatchObject({
      accountId: buyer.accountId,
      orderId: order.id,
      workBuyout: terms,
      revision: 1,
      revokedAt: null,
    });
    await expect(
      pool.query('UPDATE commerce.entitlement SET work_buyout=$3 WHERE (route,entitlement_id)=($1,$2)', [
        route,
        entitlement.id,
        JSON.stringify(completeTerms),
      ]),
    ).rejects.toMatchObject({ code: '23514', message: 'Captured Work buyout is immutable' });

    // A fixture-only second capture exposes ambiguity without manufacturing a second checkout.
    const duplicateId = newId(route);
    const duplicateOrder = newId(route);
    const insertDuplicate = (capture: WorkBuyoutTerms, subjectId = workId) =>
      pool.query(
        `INSERT INTO commerce.entitlement
         (route,entitlement_id,account_id,order_id,offer_id,target_subject_id,granted_at,revision,transaction_id,work_buyout)
         SELECT route,$3,account_id,$4,offer_id,$5,granted_at,1,$3,$6::jsonb
         FROM commerce.entitlement WHERE (route,entitlement_id)=($1,$2)`,
        [route, entitlement.id, duplicateId, duplicateOrder, subjectId, JSON.stringify(capture)],
      );
    await expect(insertDuplicate({ ...terms, programmeId: newId((workRoute + 16) & 0xffff) })).rejects.toMatchObject({
      code: '23514',
      constraint: 'entitlement_work_buyout_check',
    });
    await expect(insertDuplicate(terms, newId(workRoute))).rejects.toMatchObject({
      code: '23514',
      constraint: 'entitlement_work_buyout_subject',
    });
    const captureContext = { pool, deadline: deadlineFor(8_000) };
    const captureTime = await readNativeAccessTime(captureContext);
    const readCapture = (actor = buyer, scope = terms) =>
      readCurrentWorkBuyout(pool, {
        buyerAccountId: actor.accountId,
        authnEpoch: actor.authnEpoch,
        scope,
        time: captureTime,
        deadline: captureContext.deadline,
      });
    try {
      expect((await insertDuplicate(completeTerms)).rowCount).toBe(1);
      await expect(readCapture()).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect(await readCapture(ordinary)).toBeNull();
      expect(await readCapture(buyer, { ...terms, programmeId: newId(workRoute) })).toBeNull();
      await pool.query(
        `UPDATE commerce.entitlement SET revoked_at=clock_timestamp(),revoke_reason='refund',revision=2
         WHERE (route,entitlement_id)=($1,$2)`,
        [route, duplicateId],
      );
      expect(await readCapture()).toEqual({ entitlementId: entitlement.id, revision: 1, terms });
    } finally {
      releaseOperationalTime(captureTime);
      await pool.query('DELETE FROM commerce.entitlement WHERE (route,entitlement_id)=($1,$2)', [route, duplicateId]);
    }
    expect((await readOrderTransactions(pool, route, order.id)).map(({ kind }) => kind)).toEqual(['charge']);
    expect(await admission(first, 'en')).toBe(true);
    expectChapter(await read(first, 'en'), first, 'en');

    const translation = {
      ...(await chapter('French translation of the serial opening')),
      publicationRevisionId: first.publicationRevisionId,
      occurrenceId: first.occurrenceId,
    };
    const translationAssignment = await provisionAssignment(translation, 'fr');
    expect(await admission(translation, 'fr')).toBe(true);
    expect(await read(translation, 'fr')).toBeNull();
    const translationConsentId = await publishProtected(translation, 'fr');
    expectChapter(await read(first, 'fr'), translation, 'fr');
    expectChapter(await read(translation, 'en'), first, 'en');

    const later = await chapter('Later serial chapter');
    expect(await read(later, 'ja')).toBeNull();
    expect(await admission(later, 'ja')).toBe(false);
    await provisionAssignment(later, 'ja');
    expect(await admission(later, 'ja')).toBe(true);
    expect(await admission(later, 'en')).toBe(false);
    expect(await read(later, 'ja')).toBeNull();
    const source: ProtectedWorkReleaseSource = {
      workId,
      programmeId: terms.programmeId,
      catalogueId,
      publicationRevisionId: later.publicationRevisionId,
      occurrenceId: later.occurrenceId,
      bodyLanguage: 'ja',
      target: {
        threadId: later.threadId,
        postId: later.targetPostId,
        revisionId: later.targetRevisionId,
        sha256: later.targetSha256,
      },
    };
    const prepareConsent = (input = source) =>
      prepareProtectedWorkReleaseSource(configuration, input, deadlineFor(8_000));
    expect(await prepareConsent()).toBeNull();
    const consentId = await publishProtected(later, 'ja');
    const originalConsent = await prepareConsent();
    if (!originalConsent) throw new Error('Expected the original exact source consent');
    expect(await originalConsent.recheck()).toBe(true);
    expect(await withConnection(pool, originalConsent.check)).toBe(true);
    // Even matching coordinates and bytes cannot transfer Post consent to a manuscript.
    const manuscript = {
      catalogueId,
      documentId: later.targetPostId,
      revisionId: later.targetRevisionId,
      sha256: later.targetSha256,
    };
    expect(await prepareConsent({ ...source, target: manuscript })).toBeNull();
    expect(await prepareConsent({ ...source, target: { ...source.target, ...manuscript } })).toBeNull();
    expect(await prepareConsent({ ...source, bodyLanguage: 'en' })).toBeNull();
    expect(await prepareConsent({ ...source, programmeId: newId(workRoute) })).toBeNull();
    expect(await prepareConsent({ ...source, occurrenceId: fixture.newOccurrenceId() })).toBeNull();
    expect(await prepareConsent({ ...source, publicationRevisionId: fixture.newOccurrenceId() })).toBeNull();
    expect((await native.call('GET', `/v1/posts/${later.targetPostId}`, undefined, { anonymous: true })).status).toBe(
      404,
    );

    const changeConsent = (consentId: string, state: 'issued' | 'revoked') =>
      pool.query(
        `UPDATE content.protected_work_release_source_consent SET state=$3,consent_revision=consent_revision+1
         WHERE (route,consent_id)=($1,$2)`,
        [routeOf(consentId), consentId, state],
      );
    expect((await changeConsent(consentId, 'revoked')).rowCount).toBe(1);
    expect(await prepareConsent()).toBeNull();
    expect(await originalConsent.recheck()).toBe(false);
    expect(await withConnection(pool, originalConsent.check)).toBe(false);
    expect(await admission(later, 'ja')).toBe(true);
    expect(await read(later, 'ja')).toBeNull();
    expectChapter(await read(first, 'en'), first, 'en');
    expect((await changeConsent(consentId, 'issued')).rowCount).toBe(1);
    expect(await originalConsent.recheck()).toBe(false);
    expect(await withConnection(pool, originalConsent.check)).toBe(false);
    expectChapter(await read(later, 'ja'), later, 'ja');
    expect(await read(later, 'en')).toBeNull();
    await seedGovernanceAuthority(pool, 0, GLOBAL_CONTEXT, ordinary.accountId, ['gate:purchases']);
    expect(await read(later, 'ja', ordinary)).toBeNull();
    expect(await readOrderEntitlement(pool, route, order.id)).toEqual(entitlement);
    expect((await native.call('GET', `/v1/posts/${later.targetPostId}`, undefined, { other: true })).status).toBe(404);

    expect((await changeConsent(translationConsentId, 'revoked')).rowCount).toBe(1);
    expect(await admission(translation, 'fr')).toBe(true);
    expect(await read(translation, 'fr')).toBeNull();
    expectChapter(await read(first, 'en'), first, 'en');
    expectChapter(await read(later, 'ja'), later, 'ja');
    expect((await changeConsent(translationConsentId, 'issued')).rowCount).toBe(1);
    expectChapter(await read(translation, 'fr'), translation, 'fr');

    const changePublisherAuthority = (revision: number, state: 'authorized' | 'revoked') =>
      pool.query(
        `UPDATE commerce.work_programme_publisher_authority SET state=$3,revision=revision+1
         WHERE (route,authority_id,revision)=($1,$2,$4)`,
        [workRoute, translationAssignment.publisherAuthorityId, state, revision],
      );
    const changeAssignment = (revision: number, state: 'eligible' | 'revoked', publisherRevision: number) =>
      pool.query(
        `UPDATE commerce.work_programme_assignment
         SET state=$3,revision=revision+1,publisher_authority_revision=$5
         WHERE (route,assignment_id,revision)=($1,$2,$4)`,
        [workRoute, translationAssignment.assignmentId, state, revision, publisherRevision],
      );
    const translationContext = { pool, deadline: deadlineFor(30_000) };
    const translationTime = await readNativeAccessTime(translationContext);
    try {
      const delivery = await prepareDelivery(
        buyer,
        { binding: translation, bodyLanguage: 'fr' },
        { ...translationContext, time: translationTime },
      );
      if (!delivery) throw new Error('Expected the original translation delivery guard');
      expect(await delivery.recheck()).toBe(true);
      expect((await changePublisherAuthority(1, 'revoked')).rowCount).toBe(1);
      expect(await delivery.recheck()).toBe(false);
      expect(await read(translation, 'fr')).toBeNull();
      expectChapter(await read(first, 'en'), first, 'en');
      expectChapter(await read(later, 'ja'), later, 'ja');

      expect((await changePublisherAuthority(2, 'authorized')).rowCount).toBe(1);
      expect(await read(translation, 'fr')).toBeNull();
      expect((await changeAssignment(1, 'revoked', 1)).rowCount).toBe(1);
      await expect(changeAssignment(2, 'eligible', 1)).rejects.toMatchObject({ code: '23514' });
      expect((await changeAssignment(2, 'eligible', 3)).rowCount).toBe(1);
      expect(await delivery.recheck()).toBe(false);
      expectChapter(await read(translation, 'fr'), translation, 'fr');
      expect(await readOrderEntitlement(pool, route, order.id)).toEqual(entitlement);
    } finally {
      releaseOperationalTime(translationTime);
    }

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
    await seedGovernanceAuthority(pool, routeOf(complete.id)!, complete.id, buyer.accountId, [
      'offer:read',
      'order:create',
    ]);
    await expect(checkout(checkoutDependencies, buyer, complete.id, complete.revision, key())).rejects.toMatchObject({
      code: 'benefit_already_owned',
    });
    fake.refundRemaining(session, 'remaining');
    const refund = await claimCheckout(commands, order.id, session, key());
    const refunded = await stripe.readCheckout(session);
    expect(await commands.applyClaimedCheckoutSnapshot(refunded, refund)).toMatchObject({
      changed: true,
    });
    expect(await readOrder(pool, route, order.id)).toMatchObject({
      settlement: 'paid',
      unitAmountMinor: 1200,
      workBuyout: terms,
    });
    expect(await readFirstPaid()).toEqual(firstPaid);
    expect(await readPaidDisposition()).toEqual({
      ...firstPaid,
      disposition: { state: 'refund', observedAt: refunded.observedAt },
    });
    expect(await readOrderEntitlement(pool, route, order.id)).toMatchObject({
      id: entitlement.id,
      revision: 2,
      revokedAt: expect.any(String),
      revokeReason: 'refund',
    });
    expect(await admission(first, 'en')).toBe(false);
    expect(await admission(translation, 'fr')).toBe(false);
    expect(await admission(later, 'ja')).toBe(false);
    expect(await read(first, 'en')).toBeNull();
    expect(await read(translation, 'fr')).toBeNull();
    expect(await read(later, 'ja')).toBeNull();

    const placePartition = partitionOf(routeOf(native.realm.realmId)!);
    const sourceKey = Array.from({ length: 16 }, key).find(
      (candidate) => partitionOf(threadTarget(system.routeKey, sellerAccountId, candidate).route) !== placePartition,
    );
    if (!sourceKey) throw new Error('Could not choose a chapter in a separate partition from its publication place');
    const sourceCreation = await native.call(
      'POST',
      '/v1/threads',
      {
        title: 'Chapter credit source',
        body: fromPlainText('Previously purchased chapter'),
        licence: 'CC0-1.0',
        subjectIds: [workId],
        placeId: native.realm.realmId,
        visibility: 'published',
      },
      { key: sourceKey },
    );
    expect(sourceCreation.status).toBe(201);
    const sourceTarget = fixture.target(sourceCreation.value.thread);
    const sourcePostId = sourceTarget.postId;
    expect(partitionOf(routeOf(sourcePostId)!)).not.toBe(placePartition);
    await seedGovernanceAuthority(pool, routeOf(sourcePostId)!, sourcePostId, sellerAccountId, ['post:sell']);
    const sourceOffer = (
      await write(() =>
        commands.createOffer(
          seller,
          {
            title: 'Paid chapter',
            currency: 'usd',
            unitAmountMinor: 700,
            taxCode: offerInput.taxCode,
            postId: sourcePostId,
            targetSubjectId: workId,
          },
          key(),
        ),
      )
    ).value;
    await seedGovernanceAuthority(pool, routeOf(sourceOffer.id)!, sourceOffer.id, buyer.accountId, ['order:create']);
    const sourceOrder = await checkout(checkoutDependencies, buyer, sourceOffer.id, sourceOffer.revision, key());
    if (!sourceOrder.checkoutSessionId) throw new Error('Chapter purchase did not bind a fake session');
    fake.pay(sourceOrder.checkoutSessionId);
    expect(await refreshCheckout(commands, sourceOrder, stripe, key())).toMatchObject({ changed: true });
    const [purchasedChapter, chapterGrant] = await Promise.all([
      readOrder(pool, route, sourceOrder.id),
      readOrderEntitlement(pool, route, sourceOrder.id),
    ]);
    if (!purchasedChapter?.contentPost || !chapterGrant) throw new Error('Expected a paid Post benefit');
    const occurrenceId = fixture.newOccurrenceId();
    const cataloguePath = `/v1/hostedCatalogues/${catalogueId}`;
    const draft = await native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: fixture.threadId,
      placements: [
        { occurrenceId, parentId: null, position: 0, title: 'Paid chapter', kind: 'chapter', target: sourceTarget },
      ],
    });
    const language = 'en';
    const selectedLanguage = await native.command(
      `${cataloguePath}/occurrences/${occurrenceId}:bindLanguage`,
      {
        expectedRevisionId: draft.revisionId,
        language,
        title: 'Paid chapter',
        target: sourceTarget,
        makeDefault: true,
      },
      200,
    );
    const { revisionId: publicationRevisionId } = await native.command(
      `${cataloguePath}:publish`,
      { expectedRevisionId: selectedLanguage.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    await provisionAssignment(
      {
        workId,
        programmeId: creditTerms.programmeId,
        catalogueId,
        publicationRevisionId,
        occurrenceId,
        targetPostId: sourceTarget.postId,
        targetRevisionId: sourceTarget.revisionId,
        targetSha256: sourceTarget.sha256,
      },
      language,
    );
    const chapterId = newId(workRoute);
    const benefit = purchasedChapter.contentPost.benefit;
    await pool.query(
      `INSERT INTO content.hosted_chapter_purchase_binding
       (route,benefit_id,benefit_kind,chapter_id,creator_account_id,work_id,programme_id,catalogue_id,
        publication_revision_id,occurrence_id,body_language,thread_id,post_id,body_revision_id,body_sha256)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,decode($15,'hex'))`,
      [
        benefit.resource.route,
        benefit.resource.id,
        benefit.kind,
        chapterId,
        sellerAccountId,
        workId,
        creditTerms.programmeId,
        catalogueId,
        publicationRevisionId,
        occurrenceId,
        language,
        sourceTarget.threadId,
        sourceTarget.postId,
        sourceTarget.revisionId,
        sourceTarget.sha256,
      ],
    );
    const setPurchaseWithdrawal = (withdrawn: boolean) =>
      pool.query(
        `UPDATE content.hosted_chapter_purchase_binding SET withdrawn=$3,revision=revision+1
         WHERE route=$1 AND benefit_id=$2`,
        [benefit.resource.route, benefit.resource.id, withdrawn],
      );

    const creditOffer = (
      await write(() =>
        commands.createOffer(
          seller,
          {
            ...offerInput,
            title: 'Work funded by chapter credit',
            unitAmountMinor: 700,
            workBuyout: creditTerms,
          },
          key(),
        ),
      )
    ).value;
    await seedGovernanceAuthority(pool, routeOf(creditOffer.id)!, creditOffer.id, buyer.accountId, [
      'offer:read',
      'order:create',
    ]);
    const requestCount = fake.requests.length;
    const firstCreditQuote = await write(() => commands.quoteWorkUpgradeOffer(buyer, creditOffer.id));
    expect(firstCreditQuote).toMatchObject({
      workPriceMinor: 700,
      creditMinor: 700,
      dueMinor: 0,
      payment: { kind: 'credit-funded' },
      contributions: [
        {
          chapterId,
          chapterBindingRevision: expect.stringMatching(/^[a-f0-9]{64}$/),
          orderId: sourceOrder.id,
          orderRevision: purchasedChapter.revision,
          entitlementId: chapterGrant.id,
          entitlementRevision: chapterGrant.revision,
          settlementEvidenceId: expect.stringMatching(/^[a-f0-9]{64}$/),
          eligibleMinor: 700,
          creditMinor: 700,
        },
      ],
    });
    const accept = (binding: string) => ({ offerId: creditOffer.id, offerRevision: creditOffer.revision, binding });
    const staleConsent = accept(firstCreditQuote.binding);
    await expect(write(() => commands.createWorkUpgradeOrder(buyer, staleConsent, key()))).rejects.toMatchObject({
      reason: 'checkout-unavailable',
    });
    expect((await setPurchaseWithdrawal(true)).rowCount).toBe(1);
    await expect(write(() => commands.fulfilWorkUpgradeWithCredit(buyer, staleConsent, key()))).rejects.toMatchObject({
      reason: 'quote-changed',
    });
    expect((await setPurchaseWithdrawal(false)).rowCount).toBe(1);
    const creditQuote = await write(() => commands.quoteWorkUpgradeOffer(buyer, creditOffer.id));
    expect(creditQuote.binding).not.toBe(firstCreditQuote.binding);
    expect(creditQuote).toMatchObject({ creditMinor: 700, dueMinor: 0, payment: { kind: 'credit-funded' } });
    const [contribution] = creditQuote.contributions;
    if (!contribution) throw new Error('Expected the restored purchase membership to contribute chapter credit');
    expect(contribution.chapterBindingRevision).not.toBe(firstCreditQuote.contributions[0]?.chapterBindingRevision);
    const consent = accept(creditQuote.binding);
    const creditKey = key();
    const fulfil = (requestKey: string) =>
      write(() => commands.fulfilWorkUpgradeWithCredit(buyer, consent, requestKey));
    const funded = await fulfil(creditKey);
    const { order: fundedOrder, fulfilment } = funded.value;
    expect(funded).toMatchObject({
      replayed: false,
      value: {
        order: {
          buyerAccountId: buyer.accountId,
          creatorAccountId: sellerAccountId,
          offerId: creditOffer.id,
          offerRevision: creditOffer.revision,
          workBuyout: creditTerms,
          unitAmountMinor: 700,
          settlement: 'paid',
          checkoutSessionId: null,
          revision: 2,
        },
        quote: { binding: creditQuote.binding, workPriceMinor: 700, creditMinor: 700, dueMinor: 0 },
        fulfilment: { kind: 'credit-funded' },
      },
    });
    await expect(fulfil(key())).rejects.toMatchObject({ code: 'benefit_already_owned' });
    expect((await setPurchaseWithdrawal(true)).rowCount).toBe(1);
    expect(await fulfil(creditKey)).toEqual({ ...funded, replayed: true });
    expect(await readOrderEntitlement(pool, route, fundedOrder.id)).toMatchObject({
      id: fulfilment.entitlementId,
      accountId: buyer.accountId,
      orderId: fundedOrder.id,
      workBuyout: creditTerms,
      revision: 1,
      revokedAt: null,
    });
    expect(await readOrder(pool, route, sourceOrder.id)).toEqual(purchasedChapter);
    expect(await readOrderEntitlement(pool, route, sourceOrder.id)).toEqual(chapterGrant);
    expect(await readOrderTransactions(pool, route, fundedOrder.id)).toEqual([]);
    expect(
      await readOrderFirstPaid(pool, {
        ...firstPaidBinding,
        orderId: fundedOrder.id,
        offerId: creditOffer.id,
        offerRevision: creditOffer.revision,
      }),
    ).toBeNull();
    const evidence = await pool.query(
      `SELECT o.work_credit_funded_binding AS binding, o.transaction_id AS "transactionId",
              c.state, c.source_order_id AS "sourceOrderId", c.source_entitlement_id AS "sourceEntitlementId",
              c.source_order_revision AS "sourceOrderRevision", c.source_entitlement_revision AS "sourceEntitlementRevision",
              c.chapter_id AS "chapterId", c.chapter_binding_revision AS "chapterBindingRevision",
              c.settlement_evidence_id AS "settlementEvidenceId", c.credit_minor::text AS credit,
              r.response->>'id' AS "receiptedOrderId", r.response->'workUpgrade' AS quote,
              r.response->'creditFunded' AS fulfilment,
              EXISTS (SELECT 1 FROM commerce.checkout_creation_attempt a
                      WHERE (a.route,a.order_id)=(o.route,o.order_id)) AS "attemptedCheckout"
       FROM commerce.purchase_order o
       JOIN commerce.work_upgrade_credit c USING (route,order_id)
       JOIN core.receipt r ON r.partition_no=$3 AND r.actor_account_id=o.buyer_account_id
         AND r.command_kind='commerce.order.create' AND r.transaction_id=o.transaction_id
       WHERE o.route=$1 AND o.order_id=$2`,
      [route, fundedOrder.id, funded.partition],
    );
    expect(evidence.rows).toEqual([
      {
        binding: creditQuote.binding,
        transactionId: funded.transactionId,
        state: 'consumed',
        sourceOrderId: sourceOrder.id,
        sourceEntitlementId: chapterGrant.id,
        sourceOrderRevision: purchasedChapter.revision,
        sourceEntitlementRevision: chapterGrant.revision,
        chapterId,
        chapterBindingRevision: contribution.chapterBindingRevision,
        settlementEvidenceId: contribution.settlementEvidenceId,
        credit: '700',
        receiptedOrderId: fundedOrder.id,
        quote: funded.value.quote,
        fulfilment,
        attemptedCheckout: false,
      },
    ]);
    const providerRequests = fake.requests.slice(requestCount);
    expect(providerRequests.filter(({ method }) => method !== 'GET')).toEqual([]);
    const sessionReads = providerRequests.filter(({ path }) => path.startsWith('/v1/checkout/sessions/'));
    expect(sessionReads.length).toBeGreaterThan(0);
    expect(new Set(sessionReads.map(({ path }) => path))).toEqual(
      new Set([`/v1/checkout/sessions/${sourceOrder.checkoutSessionId}`]),
    );
  } finally {
    fake.stop();
    await fixture.close();
  }
}, 180_000);
