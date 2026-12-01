import { expect, setDefaultTimeout, test } from 'bun:test';
import type { Pool } from 'pg';
import { createNativeEconomyLedger } from '../../src/composition/economy.ts';
import { projectBatch, type CloudEvent } from '../../src/events/log.ts';
import { createFirstPostBinding, openingPublicationLocator } from '../../src/incentive/first-post-binding.ts';
import { grantFirstPostXp, readContributionTrack } from '../../src/progression/track.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';

setDefaultTimeout(180_000);

async function publications(pool: Pool, postId: string, consumer: string): Promise<CloudEvent[]> {
  const events: CloudEvent[] = [];
  for (let step = 0; step < 8; step++) {
    const batch = await projectBatch(pool, {
      consumer,
      partition: partitionOf(routeOf(postId)!),
      async apply(envelopes) {
        for (const envelope of envelopes)
          for (const event of envelope.events)
            if (event.type === publicationType && event.subject === postId) events.push(event);
      },
    });
    if (batch.status !== 'read') throw new Error(`Publication log unavailable: ${batch.status}`);
    if (batch.envelopes === 0) return events;
  }
  throw new Error('Publication log did not drain within the fixture bound');
}

test('a real published opening reaches level two and retains the independent exact test-credit result on replay', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { pool } = fixture;
    const { accountId } = fixture.author.actor;
    const draft = await fixture.thread('draft');
    expect(await publications(pool, draft.firstPost.id, 'incentive_opening_draft_test')).toEqual([]);
    expect(await readContributionTrack(pool, accountId)).toMatchObject({
      progress: { version: 1, level: 1, totalXp: 0, nextLevelXp: 100 },
      activity: [],
    });

    const published = await fixture.revise(draft.firstPost, { visibility: 'published' });
    expect(published.status).toBe(200);
    const publicRead = await fixture.call('GET', `/v1/threads/${draft.id}`, undefined, { anonymous: true });
    expect(publicRead.status).toBe(200);
    expect(publicRead.value.thread.firstPost.id).toBe(draft.firstPost.id);

    const [publication, ...duplicates] = await publications(pool, draft.firstPost.id, 'incentive_opening_test');
    if (!publication) throw new Error('Content did not publish the opening in its native log');
    expect(duplicates).toEqual([]);
    expect(publication.data).toMatchObject({
      threadId: draft.id,
      itemId: draft.firstPost.id,
      revisionId: published.value.post.revisionId,
      actorId: accountId,
    });
    const opening = openingPublicationLocator(publication);
    const reply = await fixture.reply(draft.id, 'published');
    const [replyPublication] = await publications(pool, reply.id, 'incentive_opening_test');
    if (!replyPublication) throw new Error('Content did not publish the reply in its native log');

    const ledger = createNativeEconomyLedger(pool, `test:${crypto.randomUUID()}`);
    const program = {
      id: 'test-credit-1',
      scale: 0,
      transferable: false,
      programId: 'first-post-test',
      version: '1',
      issuanceSource: 'first-post-test',
      supplyCap: '10',
      redeemable: true,
      expiresAt: null,
    };
    const wallet = { accountId, assetId: program.id };
    expect(await ledger.provisionAssetProgram(program)).toMatchObject({ kind: 'ok' });
    expect(await ledger.enrollAssetProgramRecipient({ ...wallet, issuanceSource: program.issuanceSource })).toEqual({
      kind: 'ok',
      value: null,
    });

    const achievementReceipt = crypto.randomUUID();
    const xpAttempts: string[] = [];
    const achievementAttempts: string[] = [];
    const creditAttempts: string[] = [];
    const creditReceipts: string[] = [];
    let loseCreditResponse = true;
    const ports: Parameters<typeof createFirstPostBinding>[1] = {
      // The production Content witness port is not exercised by this fixture.
      // Admit only the exact original we independently observed through the Content API and source log.
      async readApprovedOpening(locator) {
        if (
          locator.partition !== opening.partition ||
          locator.epoch !== opening.epoch ||
          locator.position !== opening.position ||
          locator.eventId !== opening.eventId
        )
          return null;
        return {
          accountId,
          sourceEventId: publication.id,
          postId: draft.firstPost.id,
          occurredAt: publication.time,
        };
      },
      admit: async (source) => source.accountId === accountId,
      async xp(input) {
        xpAttempts.push(input.actionId);
        const receipt = await grantFirstPostXp(pool, input);
        return { status: 'succeeded', ownerReceiptId: receipt.entryId };
      },
      async achievement(input) {
        achievementAttempts.push(input.actionId);
        return { status: 'succeeded', ownerReceiptId: achievementReceipt };
      },
      async test_credit(input) {
        creditAttempts.push(input.actionId);
        const issued = await ledger.issueProgramUnits({
          accountId: input.accountId,
          assetId: program.id,
          issuanceSource: program.issuanceSource,
          sourceReference: input.actionId,
          amount: '1',
        });
        if (issued.kind !== 'ok') throw new Error(`Economy issuance failed: ${issued.kind}`);
        creditReceipts.push(issued.value.operationId);
        if (loseCreditResponse) {
          loseCreditResponse = false;
          throw new Error('Interrupted after Economy committed');
        }
        return { status: 'succeeded', ownerReceiptId: issued.value.operationId };
      },
    };

    const coordinator = createFirstPostBinding(pool, ports);
    await coordinator.run(openingPublicationLocator(replyPublication));
    expect(await coordinator.read(accountId)).toBeNull();
    await expect(coordinator.run(opening)).rejects.toThrow();
    const partial = await coordinator.read(accountId);
    if (!partial) throw new Error('The opening has no durable Incentive record');
    expect(partial).toMatchObject({
      sourceEventId: publication.id,
      postId: draft.firstPost.id,
      occurredAt: publication.time,
      original: opening,
      actions: {
        xp: { result: { status: 'succeeded' } },
        achievement: { result: { status: 'succeeded', ownerReceiptId: achievementReceipt } },
        test_credit: { result: null },
      },
    });
    expect(await readContributionTrack(pool, accountId)).toMatchObject({
      progress: { version: 1, level: 2, totalXp: 100, nextLevelXp: null },
      activity: [{ kind: 'first_post', xpDelta: 100 }],
    });
    expect(await ledger.readBalance(wallet)).toMatchObject({ kind: 'ok', value: { posted: '1', available: '1' } });
    const [creditReceipt] = creditReceipts;
    if (!creditReceipt) throw new Error('The interrupted Economy action did not commit');

    const restarted = createFirstPostBinding(pool, ports);
    await restarted.run(opening);
    const accepted = await restarted.read(accountId);
    expect(accepted).toEqual({
      ...partial,
      actions: {
        ...partial.actions,
        test_credit: {
          actionId: partial.actions.test_credit.actionId,
          result: { status: 'succeeded', ownerReceiptId: creditReceipt },
        },
      },
    });
    await restarted.run(opening);
    expect(await restarted.read(accountId)).toEqual(accepted);
    expect(xpAttempts).toEqual([partial.actions.xp.actionId]);
    expect(achievementAttempts).toEqual([partial.actions.achievement.actionId]);
    expect(creditAttempts).toEqual([partial.actions.test_credit.actionId, partial.actions.test_credit.actionId]);
    expect(creditReceipts).toEqual([creditReceipt, creditReceipt]);
    const statement = await ledger.readStatement({ ...wallet, limit: 2 });
    expect(statement).toEqual({
      kind: 'ok',
      value: {
        entries: [expect.objectContaining({ kind: 'issue', postedDelta: '1' })],
        next: null,
      },
    });
  } finally {
    await fixture.close();
  }
});
