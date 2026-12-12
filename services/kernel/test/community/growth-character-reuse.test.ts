import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { bundledDigest } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { communities, seedWorkReferences } from './character-populations.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { checkGrowth, openGrowthDatabase, seed, type Population } from '../support/growth.ts';
import { closeCommunityDrivers, communityFixtureRuntime, createCommunityDriver, worker } from './community-driver.ts';
import { aliasProperty, createCharacterWork } from './character-journey.ts';
import { adoptCharacter, discussCharacter } from './character-realm.ts';

afterAll(closeCommunityDrivers);

const at = '2020-01-01T00:00:00.000Z';
const property = 'schema:character';
const body = Buffer.from(JSON.stringify(fromPlainText('Earlier discussion')));
const digest = createHash('sha256').update(body).digest();

function posts(
  route: number,
  characterId: string,
  threadRoute: number,
  owner: string,
  boardId: string,
  realmId: string,
) {
  const threadId = newId(threadRoute);
  const postId = newId(threadRoute);
  const revisionId = newId(threadRoute);
  const common = {
    route: threadRoute,
    thread_id: threadId,
    availability: 'available',
    recorded_transaction_id: crypto.randomUUID(),
  };
  const visible = {
    ...common,
    author_account_id: owner,
    visibility: 'published',
    security_revision: 1,
    created_at: at,
  };
  return {
    'content.thread': [
      {
        ...visible,
        publication_place_id: realmId,
        discussion_subject_id: characterId,
        published_at: at,
        board_id: boardId,
        title: 'Earlier discussion',
        first_post_id: postId,
      },
    ],
    'content.post': [{ ...visible, post_id: postId, reply_to_post_id: null, head_revision_id: revisionId }],
    'content.revision': [
      {
        ...common,
        post_id: postId,
        revision_id: revisionId,
        body,
        body_sha256: digest,
        search_text: 'Earlier discussion',
        licence: 'CC0-1.0',
        subject_ids: [characterId],
        board_id: boardId,
        recorded_at: at,
        media_ids: [],
      },
    ],
    'content.subject_thread': [
      {
        route,
        subject_id: characterId,
        thread_route: threadRoute,
        thread_id: threadId,
        place_id: realmId,
        kind: 'discussion',
        last_activity_at: at,
        source_epoch: 1,
        source_position: 1,
        published_at: at,
      },
    ],
  };
}

// Use a fresh check database per selected axis. With no selection the original
// cumulative series stays available to expose interactions between populations.
const axes = ['realms', 'inbound', 'revisions', 'posts', 'reactions'] as const;
const selected = process.env.REZICS_CHARACTER_GROWTH_AXIS;
if (selected !== undefined && !axes.some((axis) => axis === selected)) {
  throw new TypeError('REZICS_CHARACTER_GROWTH_AXIS must specify exactly one of ' + axes.join(', '));
}

test('one Character, one visible Realm and one linked work retain fixed read cost as populations grow', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner } = await driver.provision();
  const { system } = communityFixtureRuntime();
  await bootstrapProfile(system.database.pool, platformProfile());
  const { characterId, workId, statementId } = await createCharacterWork(driver, subjectOwner);
  const first = await adoptCharacter(driver, owner, characterId, 'Reading club');
  const second = await adoptCharacter(driver, owner, characterId, 'Character archive');
  const { discussion } = await discussCharacter(driver, owner, characterId, first.realm);
  const leadingRealm = [first.realm.realmId, second.realm.realmId].sort()[0]!;
  await worker.stop();
  const db = await openGrowthDatabase(system.database.pool.options.connectionString!);
  try {
    const app = system.createKernelForPool(db.pool);
    const route = routeOf(characterId)!;
    const targetRoute = routeOf(discussion.id)!;
    const probe = async <T>(suffix: string) => {
      const response = await app.handle(new Request(`https://content.test/v1/subjects/${characterId}${suffix}`));
      const raw = await response.text();
      expect(response.status, raw).toBe(200);
      return JSON.parse(raw) as T;
    };
    const operation = async () => {
      const { subject } = await probe<{ subject: { id: string; statements: Record<string, { id: string }[]> } }>(
        `?context=${GLOBAL_CONTEXT}&language=zh-Hant`,
      );
      expect(subject.id).toBe(characterId);
      expect(subject.statements[aliasProperty]!.map(({ id }) => id)).toEqual([statementId]);
      const { realms } = await probe<{ realms: { id: string }[] }>('/community-realms?limit=1');
      expect(realms.map(({ id }) => id)).toEqual([leadingRealm]);
      const { links } = await probe<{ links: { subject: string }[] }>(
        `/links?property=${encodeURIComponent(property)}&limit=1`,
      );
      expect(links.map(({ subject }) => subject)).toEqual([workId]);
      const response = await app.handle(
        new Request('https://content.test/v1/pages:read', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ target: { subject: characterId }, languages: ['zh-Hant'] }),
        }),
      );
      expect(response.status).toBe(200);
      const page = (await response.json()) as {
        reads: Record<string, { status: number; body?: { subject?: typeof subject } }>;
      };
      const current = Object.values(page.reads).find(
        ({ status, body }) => status === 200 && body?.subject?.id === characterId,
      );
      expect(current?.body?.subject?.statements[aliasProperty]).toEqual(subject.statements[aliasProperty]);
    };
    const count = async (from: string, id: string) =>
      (await db.admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${from}`, [id])).rows[0]!.n;
    const initialRevision = await count('semantic.revision WHERE subject_id=$1', characterId);
    const series: ({
      axis: (typeof axes)[number];
      name: string;
      key: string;
      from: string;
    } & ({ rows: NonNullable<Population['rows']> } | { works: true }))[] = [
      {
        axis: 'realms',
        name: 'adopting Realms',
        key: characterId,
        from: 'community.publication_subject_candidate WHERE subject_id=$1',
        rows: ({ route: r }) => communities(route, characterId, r, owner.id),
      },
      {
        axis: 'inbound',
        name: 'incoming work references',
        key: characterId,
        from: 'semantic.inbound_link WHERE subject_id=$1 AND present',
        works: true,
      },
      {
        axis: 'revisions',
        name: 'revision history',
        key: characterId,
        from: 'semantic.revision WHERE subject_id=$1',
        rows: ({ ordinal }) => ({
          'semantic.revision': [
            {
              route,
              subject_id: characterId,
              revision: initialRevision + ordinal + 1,
              kind: 'propose',
              release: bundledDigest,
              recorded_transaction_id: crypto.randomUUID(),
            },
          ],
        }),
      },
      {
        axis: 'posts',
        name: 'discussion openings',
        key: characterId,
        from: 'content.subject_thread WHERE subject_id=$1',
        rows: () => posts(route, characterId, targetRoute, owner.id, discussion.boardId, first.realm.realmId),
      },
      {
        axis: 'reactions',
        name: 'votes on one discussion',
        key: discussion.id,
        from: 'content.reaction WHERE target_id=$1',
        rows: ({ route: r }) => {
          const actor = newId(r);
          return {
            'access.account': [{ route: r, account_id: actor, kind: 'actor', state: 'active', transaction_id: actor }],
            'content.reaction': [
              {
                route: r,
                actor_account_id: actor,
                target_kind: 'thread',
                target_route: targetRoute,
                target_id: discussion.id,
                kind: 'upvote',
                updated_at: at,
              },
            ],
          };
        },
      },
    ];
    const errors: unknown[] = [];
    expect(series.map((item) => item.axis)).toEqual([...axes]);
    const populations = () => Promise.all(series.map((item) => count(item.from, item.key)));
    for (const axis of series) {
      if (selected !== undefined && selected !== axis.axis) continue;
      const original = await populations();
      const initial = original[series.indexOf(axis)]!;
      try {
        const report = await checkGrowth(db, {
          name: `Character reuse with ${axis.name}`,
          scales: [64, 512, 4096],
          bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
          byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
          includeBackends: true,
          async grow(database, scale, previous) {
            const range = { from: previous, to: scale };
            if ('works' in axis) await seedWorkReferences(database, route, characterId, range);
            else
              await seed(
                database,
                { name: `character ${axis.name}`, hotPartition: partitionOf(route), hotShare: 1, rows: axis.rows },
                range,
              );
            expect(await populations()).toEqual(
              original.map((base, index) => base + (series[index] === axis ? scale : 0)),
            );
          },
          operation,
        });
        console.info(
          'character-growth',
          JSON.stringify({
            axis: axis.name,
            mode: selected === undefined ? 'cumulative' : 'isolated',
            original,
            initial,
            samples: report.samples.map(({ scale, cost, seeding, statementRepetitions }) => ({
              scale,
              rows: cost.rows,
              blocks: cost.blocks,
              statements: cost.statements,
              requestBytes: cost.requestBytes,
              responseBytes: cost.responseBytes,
              // First accepted repetition, alongside the distribution's aggregate.
              // Expose plan cost and physical relation names only.
              largestReads: statementRepetitions[0]!
                .toSorted((a, b) => b.rows - a.rows)
                .slice(0, 4)
                .map(({ count, rows, blocks, node, relationIdentities }) => ({
                  count,
                  rows,
                  blocks,
                  node,
                  relations: relationIdentities?.filter(({ kind }) => kind === 'relation').map(({ name }) => name),
                })),
              seeding,
            })),
          }),
        );
      } catch (cause) {
        errors.push(new Error(`Character growth with ${axis.name} failed`, { cause }));
      }
    }
    if (errors.length) throw new AggregateError(errors, 'Character growth failures');
  } finally {
    await db.close();
  }
}, 300_000);
