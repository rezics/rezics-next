import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import { createNativeAchievementPostObservation } from '../../src/achievement/post-observation-native.ts';
import { achievementPostSource, type AchievementFirstPostClaimInput } from '../../src/achievement/post-observation.ts';
import { readAchievementProfile } from '../../src/achievement/read.ts';
import { readUnaffectingProjectionSuffixes, type CloudEvent } from '../../src/events/log.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

async function publication(pool: Pool, postId: string): Promise<CloudEvent> {
  const route = routeOf(postId);
  if (route === null) throw new Error('The published post has no native route');
  const partition = partitionOf(route);
  const { rows } = await pool.query<{ epoch: number; position: string; id: string }>(
    'SELECT epoch,position::text,id FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3 LIMIT 2',
    [partition, publicationType, postId],
  );
  expect(rows).toHaveLength(1);
  const source = rows[0]!;
  const through = BigInt(source.position);
  const events: CloudEvent[] = [];
  const complete = await readUnaffectingProjectionSuffixes(
    pool,
    [{ partition, epoch: source.epoch, after: through - 1n, through }],
    (envelopes) => {
      for (const { events: native } of envelopes) {
        events.push(
          ...native.filter(
            ({ id, type, subject }) => id === source.id && type === publicationType && subject === postId,
          ),
        );
      }
      return events.length === 1;
    },
  );
  expect(complete).toBe(true);
  return events[0]!;
}

test('a public opening followed by a public reply earns one cumulative achievement with durable private proof', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const accountId = author.actor.accountId;
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:achievements']);
    const version = { key: 'two-approved-posts', version: 1 };
    await createAchievementDraft(pool, {
      ...version,
      title: 'Two approved posts',
      description: 'Publish an opening and another approved post.',
      hidden: false,
      profileEligible: true,
      inboxEligible: true,
      approvedPosts: 2,
      adoptedCorrections: 0,
    });
    await publishAchievementDefinition(pool, version);

    // The trial account is outside the independently owned first-post Incentive policy.
    const claimLookups: AchievementFirstPostClaimInput[] = [];
    const observation = createNativeAchievementPostObservation(
      {
        pool,
        access: realmAwareContentAccess(system.access),
        tokens: system.tokenKeys,
        clock: () => new Date(),
      },
      async (account) => {
        claimLookups.push(account);
        return { kind: 'outside-policy' };
      },
    );
    const observe = (event: CloudEvent) => observation.run(event, { deadline: Date.now() + 30_000 });
    const member = async () => {
      const response = await fixture.call('GET', '/v1/achievements');
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      return response.value;
    };
    const source = 'approved-post';
    const receipt = (sourceId: string, event: CloudEvent) =>
      ({ accountId, source, sourceId, eventId: event.id }) as const;

    // Publishing the draft creates the first native contribution and leaves the award pending.
    const thread = await fixture.thread('draft');
    const opening = thread.firstPost;
    const published = await fixture.revise(opening, { visibility: 'published' });
    expect(published.status, JSON.stringify(published.value)).toBe(200);
    const openingEvent = await publication(pool, opening.id);
    const first = { receipt: receipt(opening.id, openingEvent), unlocks: [] };
    expect(await observe(openingEvent)).toEqual({ kind: 'recorded', result: first });
    expect(await member()).toMatchObject({
      rows: [{ ...version, state: 'in-progress', requirements: [{ source, count: 1, required: 2 }] }],
      next: null,
    });

    // A separate public reply is credited to the same author and completes the only award.
    const reply = await fixture.reply(thread.id, 'published');
    const replyEvent = await publication(pool, reply.id);
    expect(replyEvent.id).not.toBe(openingEvent.id);
    const replySource = achievementPostSource(replyEvent);
    if (!replySource) throw new Error('The original reply has no Achievement locator');
    const second = { receipt: receipt(reply.id, replyEvent), unlocks: [version] };
    expect(await observation.runPublication(replySource.locator, { deadline: Date.now() + 30_000 })).toEqual({
      kind: 'recorded',
      result: second,
    });
    const earned = await member();
    expect(earned).toMatchObject({
      rows: [
        {
          ...version,
          state: 'earned',
          canShowProfile: false,
          requirements: [{ source, count: 2, required: 2 }],
          evidence: expect.arrayContaining([
            { source, reference: opening.id, occurredAt: new Date(openingEvent.time).toISOString() },
            { source, reference: reply.id, occurredAt: new Date(replyEvent.time).toISOString() },
          ]),
        },
      ],
      next: null,
    });
    expect(earned.rows[0].evidence).toHaveLength(2);
    expect(await readAchievementProfile(pool, accountId)).toEqual([]);
    const stranger = await fixture.call('GET', '/v1/achievements', undefined, { other: true });
    expect(stranger.status).toBe(403);
    expect(JSON.stringify(stranger.value)).not.toContain(reply.id);

    // Reopening both actual events returns their original receipts and preserves the private award.
    expect(await observe(openingEvent)).toEqual({ kind: 'replayed', result: first });
    expect(await observe(replyEvent)).toEqual({ kind: 'replayed', result: second });
    expect(await member()).toEqual(earned);
    expect(claimLookups).toEqual([{ accountId, occurredAt: openingEvent.time }]);
  } finally {
    await fixture.close();
  }
}, 180_000);
