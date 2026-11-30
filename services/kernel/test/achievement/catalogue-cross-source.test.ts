import { expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { recordAchievementEvidence } from '../../src/achievement/award.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import { createAchievementEffect } from '../../src/achievement/effect.ts';
import { readPublicPostPublication } from '../../src/content/public-opening-publication.ts';
import { registerEffects, relayEffects } from '../../src/events/effects.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { readAdoptedContributionEvidence } from '../../src/semantic/adopted-contribution-evidence.ts';
import { SUBJECT_REVISED } from '../../src/semantic/events.ts';
import { postPublicationFixture, publicationType } from '../content/support/post-publication-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

function home(id: string) {
  const route = routeOf(id);
  if (route === null) throw new Error('The native source ID is missing its route');
  return partitionOf(route);
}

function urlStatement(url: string) {
  const snak = (content: string) => ({ property: { id: 'schema:url' }, value: { type: 'value', content } });
  return { ...snak(url), references: [{ parts: [snak('https://example.test/evidence')] }] };
}

test('two approved posts and an adopted correction qualify the actual contributor exactly once', async () => {
  const effects = registerEffects([
    createAchievementEffect({ catalogue: readAdoptedContributionEvidence, includePosts: false }),
  ]);
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const contributor = author.actor.accountId;
    const editor = system.actors.other.actor.accountId;
    expect(editor).not.toBe(contributor);
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, contributor, [
      'gate:achievements',
      'statement:propose',
      'subject:batch_write',
    ]);
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, editor, [
      'gate:achievements',
      'context:accept',
      'context:adopt',
      'subject:create',
    ]);

    const definition = {
      key: 'cross-source-contributor',
      version: 1,
      title: 'Cross-source contributor',
      description: 'Publish two posts and have a catalogue correction adopted.',
      hidden: false,
      profileEligible: true,
      inboxEligible: true,
      approvedPosts: 2,
      adoptedCorrections: 1,
    };
    await createAchievementDraft(pool, definition);
    await publishAchievementDefinition(pool, { key: definition.key, version: definition.version });
    const content = {
      pool,
      access: realmAwareContentAccess(system.access),
      tokens: system.tokenKeys,
      clock: () => new Date(),
    };
    async function recordPost(id: string) {
      const partition = home(id);
      const { rows } = await pool.query<{ epoch: number; position: string; eventId: string }>(
        'SELECT epoch, position::text, id::text AS "eventId" FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3 LIMIT 2',
        [partition, publicationType, id],
      );
      expect(rows).toHaveLength(1);
      const source = await readPublicPostPublication(
        content,
        { ...rows[0]!, partition },
        { deadline: Date.now() + 30_000 },
      );
      if (!source || source.accountId !== contributor || source.postId !== id)
        throw new Error('The Content publication does not match');
      const recorded = await recordAchievementEvidence(pool, {
        accountId: source.accountId,
        source: 'approved-post',
        sourceId: id,
        eventId: source.sourceEventId,
        occurredAt: source.occurredAt,
        profileSafe: false,
      });
      expect(recorded).toEqual({
        receipt: { accountId: contributor, source: 'approved-post', sourceId: id, eventId: source.sourceEventId },
        unlocks: [],
      });
    }
    async function drain(sourceId: string) {
      for (let batch = 0; batch < 10; batch += 1) {
        const result = await relayEffects(pool, effects, home(sourceId));
        if (result.status !== 'read') throw new Error(`Achievements relay stopped: ${result.status}`);
        if (result.envelopes === 0) return;
      }
      throw new Error('Achievements relay did not drain the source partition');
    }

    async function call(path: string, status: number, body?: object, other = false) {
      const response = await fixture.call(body ? 'POST' : 'GET', path, body, { other });
      expect(response.status, JSON.stringify(response.value)).toBe(status);
      return response.value;
    }

    const memberPath = '/v1/achievements';
    const requirement = (source: string, count: number, required: number) => ({ source, count, required });
    async function progress(posts: number, corrections: number, other = false) {
      const page = await call(memberPath, 200, undefined, other);
      expect(page).toMatchObject({
        rows: [
          {
            key: definition.key,
            state: 'in-progress',
            requirements: [
              requirement('approved-post', posts, 2),
              requirement('adopted-catalogue-correction', corrections, 1),
            ],
          },
        ],
        next: null,
      });
      expect(page.rows[0]).not.toHaveProperty('evidence');
    }

    // The author first qualifies one post, then a separate published reply.
    const thread = await fixture.thread('draft');
    const opening = thread.firstPost;
    const published = await fixture.revise(opening, { visibility: 'published' });
    expect(published.status, JSON.stringify(published.value)).toBe(200);
    await recordPost(opening.id);
    await progress(1, 0);
    const reply = await fixture.reply(thread.id, 'published');
    await recordPost(reply.id);
    await progress(2, 0);

    const created = await call(
      '/v1/subjects',
      201,
      {
        type: 'schema:Person',
        labels: { en: 'Native cross-source contribution' },
      },
      true,
    );
    const subject = created.subject.id as string;
    const adoptionPath = `/v1/subjects/${subject}:adopt`;
    const adoptionFor = (candidate: string, expectedHead: number | null) => ({
      context: GLOBAL_CONTEXT.id,
      property: 'schema:url',
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
      expected_head: expectedHead,
    });
    const accept = (candidate: string) =>
      call(
        `/v1/subjects/${subject}/candidates/${candidate}:accept`,
        200,
        {
          context: GLOBAL_CONTEXT.id,
          expected_head: null,
        },
        true,
      );

    // The same signed-in contributor also imports a sourced proposal. Its real adoption must earn no credit.
    const bulk = await call('/v1/subjects:batchWrite', 200, {
      commands: [
        {
          op: 'propose',
          key: crypto.randomUUID(),
          source: {
            source: 'openlibrary',
            external_id: crypto.randomUUID(),
            record_revision: '1',
            digest: 'b'.repeat(64),
            converter_revision: 'review@1',
            field_group: 'facts',
          },
          subject,
          statement: urlStatement(`https://example.test/import/${crypto.randomUUID()}`),
        },
      ],
    });
    expect(bulk.results[0]).toMatchObject({
      status: 201,
      value: { candidate: expect.any(String), revision: expect.any(Number) },
    });
    const imported = bulk.results[0].value.candidate as string;
    await accept(imported);
    const importAdoption = await call(adoptionPath, 200, adoptionFor(imported, null), true);
    expect(
      await readAdoptedContributionEvidence(pool, { subjectId: subject, revision: importAdoption.revision }),
    ).toEqual([]);
    await drain(subject);
    await progress(2, 0);

    // The editor accepts the contributor's ordinary proposal. It still needs adoption.
    const proposal = await call(`/v1/subjects/${subject}/candidates`, 201, {
      statement: urlStatement(`https://example.test/correction/${crypto.randomUUID()}`),
    });
    const candidate = proposal.candidate as string;
    await accept(candidate);
    await drain(subject);
    await progress(2, 0);

    // Adopt the accepted proposal through Semantic's ordinary native command and relay its exact revision.
    const adoption = adoptionFor(candidate, importAdoption.adoption.head);
    const key = crypto.randomUUID();
    const accepted = await fixture.call('POST', adoptionPath, adoption, { other: true, key });
    expect(accepted.status, JSON.stringify(accepted.value)).toBe(200);
    expect(
      await readAdoptedContributionEvidence(pool, { subjectId: subject, revision: accepted.value.revision }),
    ).toEqual([{ sourceId: candidate, accountId: contributor }]);
    const sourceRows = () =>
      pool.query<{ id: string; data: { id: string; revision: number; kind: string } }>(
        "SELECT id,data FROM core.outbox WHERE partition_no=$1 AND type=$2 AND subject=$3 AND data->>'kind'='adopt' AND (data->>'revision')::integer=$4",
        [home(subject), SUBJECT_REVISED, subject, accepted.value.revision],
      );
    const sources = (await sourceRows()).rows;
    expect(sources).toEqual([
      {
        id: expect.any(String),
        data: { id: subject, revision: accepted.value.revision, kind: 'adopt' },
      },
    ]);
    const lostAcknowledgement = new Error('Lost acknowledgement after Catalogue evidence commit');
    await expect(
      relayEffects(pool, effects, home(subject), ({ stage }) => {
        if (stage === 'enqueue') throw lostAcknowledgement;
      }),
    ).rejects.toBe(lostAcknowledgement);

    // Only the contributor sees evidence. The editor's adoption grants no personal credit.
    const earned = await call(memberPath, 200);
    expect(earned.rows).toMatchObject([
      {
        key: definition.key,
        version: definition.version,
        state: 'earned',
        canShowProfile: false,
        requirements: [requirement('approved-post', 2, 2), requirement('adopted-catalogue-correction', 1, 1)],
      },
    ]);
    expect(earned.rows[0].evidence).toHaveLength(3);
    expect(earned.rows[0].evidence).toEqual(
      expect.arrayContaining([
        { source: 'approved-post', reference: opening.id, occurredAt: expect.any(String) },
        { source: 'approved-post', reference: reply.id, occurredAt: expect.any(String) },
        { source: 'adopted-catalogue-correction', reference: candidate, occurredAt: expect.any(String) },
      ]),
    );
    await progress(0, 0, true);
    expect(await call(`${memberPath}/profile/${contributor}`, 200, undefined, true)).toEqual([]);
    const anonymous = await fixture.call('GET', memberPath, undefined, { anonymous: true });
    expect(anonymous.status).toBe(403);
    expect(JSON.stringify(anonymous.value)).not.toContain(candidate);

    // Recover both the original command and the still-unacknowledged effect.
    const replay = await fixture.call('POST', adoptionPath, adoption, { other: true, key });
    expect(replay.status, JSON.stringify(replay.value)).toBe(200);
    expect(replay.value.revision).toBe(accepted.value.revision);
    expect((await sourceRows()).rows).toEqual(sources);
    await drain(subject);
    expect(await call(memberPath, 200)).toEqual(earned);
    expect(
      (
        await pool.query(
          "SELECT account_id,source_id,event_id FROM achievement.evidence WHERE source='adopted-catalogue-correction'",
        )
      ).rows,
    ).toEqual([{ account_id: contributor, source_id: candidate, event_id: sources[0]!.id }]);
  } finally {
    await fixture.close();
  }
}, 180_000);
