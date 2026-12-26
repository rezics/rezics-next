import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import {
  createAchievementDraft,
  listAchievementDefinitions,
  publishAchievementDefinition,
} from '../../src/achievement/definitions.ts';
import { createAchievementEffect } from '../../src/achievement/effect.ts';
import { readAchievementProfile, readMemberAchievements } from '../../src/achievement/read.ts';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { EFFECTS_CONSUMER, registerEffects, relayEffects } from '../../src/events/effects.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

test('the author earns one achievement for a published draft even when relay acknowledgement is lost twice', async () => {
  const achievementEffect = createAchievementEffect({});
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const effects = registerEffects([achievementEffect], pool);
    const accountId = author.actor.accountId;
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:achievements']);
    const definition = {
      key: 'first-approved-post',
      version: 1,
      title: 'First approved post',
      description: 'Publish your first post.',
      hidden: false,
      profileEligible: true,
      inboxEligible: true,
      approvedPosts: 1,
      adoptedCorrections: 0,
    };
    await createAchievementDraft(pool, definition);
    await publishAchievementDefinition(pool, { key: definition.key, version: definition.version });
    const hidden = {
      ...definition,
      key: 'hidden-follow-up',
      title: 'Hidden follow-up',
      hidden: true,
      profileEligible: false,
      inboxEligible: false,
      approvedPosts: 2,
    };
    await createAchievementDraft(pool, hidden);
    await publishAchievementDefinition(pool, { key: hidden.key, version: hidden.version });

    // The native draft must not qualify before Content accepts its publication.
    const thread = await fixture.thread('draft');
    const post = thread.firstPost;
    const route = routeOf(post.id);
    if (route === null) throw new Error('The native post ID is missing its route');
    const partition = partitionOf(route);
    const checkpoint = async () => {
      const result = await pool.query<{ position: string }>(
        'SELECT position::text FROM core.consumer_checkpoint WHERE consumer=$1 AND partition_no=$2',
        [EFFECTS_CONSUMER, partition],
      );
      return result.rows[0]?.position ?? '0';
    };
    expect(await relayEffects(pool, effects, partition)).toMatchObject({ status: 'read' });
    expect((await readMemberAchievements(pool, accountId)).rows).toMatchObject([
      { key: definition.key, state: 'in-progress' },
    ]);
    const beforePublication = await checkpoint();

    const requestKey = crypto.randomUUID();
    const input = { body: fromPlainText('Published contribution'), visibility: 'published' };
    const published = await fixture.revise(post, input, { key: requestKey });
    expect(published.status).toBe(200);
    expect(published.value.post).toMatchObject({ id: post.id, visibility: 'published' });
    const sourceRows = () =>
      pool.query<{ id: string; position: string; event_seq: number; data: { actorId: string; revisionId: string } }>(
        'SELECT id,position::text,event_seq,data FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3',
        [partition, publicationType, post.id],
      );
    const source = (await sourceRows()).rows;
    expect(source).toHaveLength(1);
    expect(source[0]!.data).toMatchObject({ actorId: accountId, revisionId: published.value.post.revisionId });
    const publication = source[0]!;

    // A process can lose acknowledgement after committed admission. Observe the original proof before recovery.
    const interruption = new Error('Lost relay acknowledgement after native achievement admission');
    const interrupt = () =>
      relayEffects(pool, effects, partition, (progress) => {
        if (progress.stage === 'enqueue') throw interruption;
      });
    await expect(interrupt()).rejects.toBe(interruption);
    expect(await checkpoint()).toBe(beforePublication);
    const afterAdmission = await readMemberAchievements(pool, accountId);
    expect(afterAdmission.rows).toMatchObject([
      {
        key: definition.key,
        version: definition.version,
        state: 'earned',
        title: definition.title,
        canShowProfile: false,
        evidence: [{ source: 'approved-post', reference: post.id, occurredAt: expect.any(String) }],
        corrections: [],
      },
    ]);
    const replacement = { ...definition, version: 2, title: 'First published contribution' };
    await createAchievementDraft(pool, replacement);
    await publishAchievementDefinition(pool, { key: replacement.key, version: replacement.version });
    expect((await listAchievementDefinitions(pool)).rows.filter(({ key }) => key === definition.key)).toMatchObject([
      { version: 1, state: 'retired' },
      { version: 2, state: 'published' },
    ]);
    await expect(interrupt()).rejects.toBe(interruption);
    expect(await checkpoint()).toBe(beforePublication);
    expect(await readMemberAchievements(pool, accountId)).toEqual(afterAdmission);

    // The original HTTP command and the relay can both retry without replacing evidence or adding awards.
    const replay = await fixture.revise(post, input, { key: requestKey });
    expect(replay.status, JSON.stringify(replay.value)).toBe(200);
    expect(replay.value.post.revisionId).toBe(published.value.post.revisionId);
    expect((await sourceRows()).rows).toEqual(source);
    expect(await relayEffects(pool, effects, partition)).toMatchObject({
      status: 'read',
      position: BigInt(publication.position),
    });
    expect(await relayEffects(pool, effects, partition)).toEqual({
      status: 'read',
      envelopes: 0,
      position: BigInt(publication.position),
    });
    expect(await checkpoint()).toBe(publication.position);
    expect(await readMemberAchievements(pool, accountId)).toEqual(afterAdmission);
    expect(
      (
        await pool.query(
          'SELECT source,source_id,event_id,profile_safe FROM achievement.evidence WHERE account_id=$1',
          [accountId],
        )
      ).rows,
    ).toEqual([{ source: 'approved-post', source_id: post.id, event_id: publication.id, profile_safe: false }]);
    expect(
      (
        await pool.query(
          'SELECT consumer,state FROM core.history_event_consumer WHERE partition_no=$1 AND position=$2 AND event_seq=$3',
          [partition, publication.position, publication.event_seq],
        )
      ).rows,
    ).toEqual([{ consumer: achievementEffect.name, state: 'transferred' }]);
    expect(await readAchievementProfile(pool, accountId)).toEqual([]);
    expect((await readMemberAchievements(pool, system.actors.other.actor.accountId)).rows).toMatchObject([
      { key: definition.key, state: 'in-progress' },
    ]);
    const member = await fixture.call('GET', '/v1/achievements');
    expect(member.status).toBe(200);
    expect(member.value).toEqual(afterAdmission);
    for (const options of [{ anonymous: true }, { other: true }]) {
      const foreign = await fixture.call('GET', '/v1/achievements', undefined, options);
      expect(foreign.status).toBe(403);
      expect(JSON.stringify(foreign.value)).not.toContain(post.id);
    }
  } finally {
    await fixture.close();
  }
}, 180_000);
