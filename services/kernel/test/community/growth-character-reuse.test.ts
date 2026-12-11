import { afterAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { itemFacts } from '../../src/semantic/item.ts';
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

// Preserve the two real leading keys even if the command assigned a derived ID.
const later = (route: number) => 'ffffffff' + newId(route).slice(8);

function references(route: number, characterId: string, sourceRoute: number) {
  const id = later(sourceRoute);
  const transaction = crypto.randomUUID();
  const type = 'schema:Book';
  const facts = itemFacts(
    id,
    {
      labels: { en: 'Z collected works' },
      statements: {
        [property]: [
          {
            property: { id: property },
            value: { type: 'value', content: characterId },
            qualifiers: [],
            references: [],
          },
        ],
      },
    },
    type,
    bundledRelease,
  );
  const row = { route: sourceRoute, subject_id: id, recorded_transaction_id: transaction };
  return {
    'semantic.subject': [{ ...row, type, current_facts: facts.length, current_release: bundledDigest }],
    'semantic.revision': [{ ...row, revision: 1, kind: 'create', release: bundledDigest }],
    'semantic.fact': facts.map((fact) => ({
      ...fact,
      ...row,
      release: fact.kind === 'statement' ? bundledDigest : null,
      relation: fact.kind === 'statement',
    })),
    'semantic.inbound_link': [
      {
        route,
        subject_id: characterId,
        context_id: GLOBAL_CONTEXT,
        property,
        source_subject_id: id,
        statement_id: facts.find(({ kind }) => kind === 'statement')!.statement_id,
        source_revision: 1,
        present: true,
        recorded_transaction_id: transaction,
        source_type: type,
        order_key: 'zzzz' + id,
      },
    ],
  };
}

function communities(route: number, characterId: string, realmRoute: number, owner: string) {
  const realmId = later(realmRoute);
  const revisionId = newId(realmRoute);
  const realm = {
    route: realmRoute,
    realm_id: realmId,
    visibility: 'public',
    context_id: GLOBAL_CONTEXT,
    created_at: at,
  };
  const key = {
    route: realmRoute,
    realm_id: realmId,
    subject_id: characterId,
    publication_id: newId(realmRoute),
    verdict: 'adopt',
  };
  return {
    'community.realm': [{ ...realm, state: 'active', creator: owner, head_revision_id: revisionId }],
    'community.realm_revision': [
      { ...realm, revision_id: revisionId, predecessor: null, title: 'Later Realm', summary: '', author: owner },
    ],
    'community.publication': [{ ...key, created_at: at, actor: owner }],
    'community.publication_head': [{ ...key, published_at: at }],
    'community.publication_subject_candidate': [{ route, subject_id: characterId, realm_id: realmId }],
  };
}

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

test('one Character, one visible Realm and one linked work retain fixed read cost under independent growth', async () => {
  const driver = await createCommunityDriver();
  const { owner, subjectOwner } = await driver.provision();
  const { system } = communityFixtureRuntime();
  const { characterId, workId, statementId } = await createCharacterWork(driver, subjectOwner);
  const first = await adoptCharacter(driver, owner, characterId, 'Reading club');
  const second = await adoptCharacter(driver, owner, characterId, 'Character archive');
  const { board, discussion } = await discussCharacter(driver, owner, characterId, first.realm);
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
    };
    const count = async (from: string, id: string) =>
      (await db.admin.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${from}`, [id])).rows[0]!.n;
    const initialRevision = await count('semantic.revision WHERE subject_id=$1', characterId);
    const series: {
      name: string;
      key: string;
      from: string;
      rows: NonNullable<Population['rows']>;
      finish?: NonNullable<Population['finish']>;
    }[] = [
      {
        name: 'adopting Realms',
        key: characterId,
        from: 'community.publication_subject_candidate WHERE subject_id=$1',
        rows: ({ route: r }) => communities(route, characterId, r, owner.id),
      },
      {
        name: 'incoming work references',
        key: characterId,
        from: 'semantic.inbound_link WHERE subject_id=$1 AND present',
        rows: ({ route: r }) => references(route, characterId, r),
        finish: async (admin, { from, to }) => {
          await admin.query(
            `UPDATE semantic.inbound_link_count SET value=value+$3::int
              WHERE route=$1 AND subject_id=$2 AND property='schema:character'
                AND filter_value='00000000-0000-0000-0000-000000000000'`,
            [route, characterId, to - from],
          );
        },
      },
      {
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
        name: 'discussion openings',
        key: characterId,
        from: 'content.subject_thread WHERE subject_id=$1',
        rows: () => posts(route, characterId, targetRoute, owner.id, board.id, first.realm.realmId),
      },
      {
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
    for (const axis of series) {
      const initial = await count(axis.from, axis.key);
      const population: Population = {
        name: `character ${axis.name}`,
        hotPartition: partitionOf(route),
        hotShare: 1,
        rows: axis.rows,
        ...(axis.finish ? { finish: axis.finish } : {}),
      };
      try {
        const report = await checkGrowth(db, {
          name: `Character reuse with ${axis.name}`,
          scales: [64, 512, 4096],
          bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
          byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
          includeBackends: true,
          async grow(database, scale, previous) {
            await seed(database, population, { from: previous, to: scale });
            expect(await count(axis.from, axis.key)).toBe(initial + scale);
          },
          operation,
        });
        console.info(
          'character-growth',
          JSON.stringify({
            axis: axis.name,
            initial,
            samples: report.samples.map(({ scale, cost, seeding }) => ({
              scale,
              rows: cost.rows,
              blocks: cost.blocks,
              statements: cost.statements,
              requestBytes: cost.requestBytes,
              responseBytes: cost.responseBytes,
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
