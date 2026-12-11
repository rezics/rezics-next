import { afterAll, expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import type { FeedPage } from '../../src/content/feed-contract.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
} from '../community/community-driver.ts';
import { aliasProperty, correctCharacter, readCharacter } from '../community/character-journey.ts';
import { replayJourneys, scoreJourneys, type Journey, type Observation } from './support/scheduled-journeys.ts';
import { settleJourneyEffects, sharedSubjectClient } from './support/shared-subject.ts';

afterAll(closeCommunityDrivers);

type Page = { posts: { id: string; viewerReaction?: string | null; reactions: Record<string, number> }[] };
type Lane = 'forum' | 'wiki' | 'reading' | 'vote';
const all: Lane[] = ['forum', 'wiki', 'reading', 'vote'];

// The same visitor schedule and the same Auth actors use an isolated migrated DB and the normal worker.
// The community driver raises write-rate limits and omits OpenSearch. This is an interference test only.
test('readers follow a discussion, cited Character and exact saved chapter during a release and votes', async () => {
  const driver = await createCommunityDriver({ sharedSubject: true, settleTimeoutMs: 90_000 });
  try {
    const people = await driver.provision();
    console.info('shared-subject-ready', 'authenticated readers');
    const { member, subjectOwner } = people;
    const { get, prepare, author } = sharedSubjectClient(driver, people);
    const { primary, other, article, foreign, first, separateReading, next, unrelated } = await prepare();
    console.info('shared-subject-ready', 'saved reading and exact replay');
    const { observer, system } = communityFixtureRuntime();
    const pool = system.database.pool;
    const history: { phase: string; rows: Observation[] }[] = [];
    const pages = (thread: string) => `/v1/threads/${thread}/posts?limit=20`;
    const feed = async () => {
      const list = await get<FeedPage>('/v1/feedItems?stream=following&kind=thread&limit=20', member);
      expect(list.sources.following).toBe('ready');
      expect(list.feedItems.filter((item) => item.key.id === article.id)).toHaveLength(1);
      expect(list.feedItems.some((item) => item.key.id === foreign.id)).toBe(false);
    };
    const posts = async () => {
      const page = await get<Page>(pages(article.id));
      expect(page.posts[0]!.id).toBe(article.firstPost.id);
      expect(page.posts[0]).not.toHaveProperty('viewerReaction');
    };
    const links = async ({ characterId, workId }: typeof primary) => {
      const linked = await get<{ links: { subject: string }[] }>(
        `/v1/subjects/${characterId}/links?property=schema%3Acharacter&limit=2`,
      );
      expect(linked.links.map((link) => link.subject)).toEqual([workId]);
    };
    const wiki = async ({ characterId }: typeof primary) => {
      const subject = await readCharacter(driver, characterId);
      expect(subject.id).toBe(characterId);
      expect(subject.statements[aliasProperty]![0]!.references[0]!.parts[0]!.value.content).toMatch(/^https:\/\//);
    };
    const vote = async (target: typeof article, index: number) => {
      const path = `/v1/posts/${target.firstPost.id}/reaction`;
      const kind = ['upvote', 'downvote', null][index % 3] ?? null;
      const response = await driver.request({
        actor: member,
        path,
        method: kind === null ? 'DELETE' : 'PUT',
        key: JSON.stringify(crypto.randomUUID()),
        ...(kind === null ? {} : { body: { kind } }),
      });
      expect(response.status).toBe(kind === null ? 204 : 200);
      if (kind !== null) expect(await response.json()).toEqual({ kind });
      const confirmed = await get<Page>(pages(target.id), member);
      expect(confirmed.posts[0]).toMatchObject({ id: target.firstPost.id, viewerReaction: kind });
    };
    // The worker must have delivered the original thread before the clock starts.
    await settleJourneyEffects();
    await feed();
    await posts();
    for (const pair of [primary, other]) {
      await wiki(pair);
      await links(pair);
    }
    console.info('shared-subject-ready', 'eligible feed, posts and linked characters');
    const counters = async () => {
      const result = await pool.query<{ events: string; operations: string }>(`
        SELECT (SELECT sum(position)::text FROM core.partition) AS events,
               (SELECT count(*)::text FROM dbos.workflow_status) AS operations`);
      return result.rows[0]!;
    };
    const phase = async (
      name: string,
      lanes: Lane[],
      options: { split?: boolean; otherVotes?: boolean; release?: boolean } = {},
    ) => {
      const target = options.split || options.otherVotes ? foreign : article;
      const pair = options.split ? other : primary;
      const reading = options.split ? separateReading : first;
      const plan: Journey[] = [];
      const lag: Record<string, number> = {};
      // Four starts per second per lane. Two alternating actions per lane and four full vote cycles.
      for (let i = 0; i < 12; i++) {
        const dueMs = i * 250;
        const enqueue = (lane: Lane, action: string, run: Journey['run']) => {
          if (lanes.includes(lane)) plan.push({ name: action, dueMs, budgetMs: 250, run });
        };
        enqueue('forum', i % 2 ? 'posts' : 'following', i % 2 ? posts : feed);
        enqueue('wiki', i % 2 ? 'links' : 'entry', i % 2 ? () => links(pair) : () => wiki(pair));
        enqueue('reading', i % 2 ? 'resume' : 'chapter', i % 2 ? reading.resume : reading.read);
        enqueue('vote', 'vote', () => vote(target, i));
      }
      if (options.release) {
        const dueMs = 750,
          budgetMs = 1_000;
        plan.push({
          name: 'publish',
          dueMs,
          budgetMs,
          run: async () => {
            const start = performance.now();
            const visible = await (options.split ? unrelated : next).publish();
            const ack = performance.now();
            await visible.read();
            lag.publicationAck = ack - start;
            lag.publicationReadback = performance.now() - ack;
          },
        });
        plan.push({
          name: 'reply',
          dueMs,
          budgetMs,
          run: async () => {
            const start = performance.now();
            const { post } = await author<{ post: { id: string } }>(`/v1/threads/${article.id}/posts`, {
              body: fromPlainText('Which source supports this reading?'),
              licence: 'CC0-1.0',
            });
            const ack = performance.now();
            expect((await get<Page>(pages(article.id), member)).posts.some((row) => row.id === post.id)).toBe(true);
            lag.replyAck = ack - start;
            lag.replyReadback = performance.now() - ack;
          },
        });
        plan.push({
          name: 'correction',
          dueMs,
          budgetMs,
          run: async () => {
            const start = performance.now();
            const candidate = await correctCharacter(
              driver,
              pair.characterId,
              subjectOwner,
              subjectOwner,
              options.split ? 1 : 0,
            );
            const ack = performance.now();
            const visible = await readCharacter(driver, pair.characterId);
            expect(visible.statements[aliasProperty]![0]!.id).toBe(candidate);
            lag.correctionAck = ack - start;
            lag.correctionReadback = performance.now() - ack;
          },
        });
      }
      const initial = await settleJourneyEffects();
      const before = await counters();
      const sql = observer.records.length;
      const cpu = process.cpuUsage();
      const start = performance.now();
      const rows = await replayJourneys(plan, 250, 16);
      const finished = performance.now();
      const usage = process.cpuUsage(cpu);
      const requestsSql = observer.records.length - sql;
      history.push({ phase: name, rows });
      const settled = await settleJourneyEffects();
      const drainMs = performance.now() - finished;
      const after = await counters();
      console.info(
        'shared-subject',
        JSON.stringify({
          name,
          lanes,
          score: scoreJourneys(rows),
          attempts: rows.map(({ name, dueMs, dispatchedMs, completedMs, error }) => [
            name,
            dueMs,
            dispatchedMs,
            completedMs,
            error === undefined,
          ]),
          lag,
          elapsedMs: finished - start,
          drainMs,
          statementsDuringVisits: requestsSql,
          maintenancePending: [initial.maintenance, settled.maintenance],
          processCpuUs: usage,
          partitionAdvance: Number(after.events) - Number(before.events),
          workflowRowsDelta: Number(after.operations) - Number(before.operations),
          failures: rows.filter((row) => row.error !== undefined || row.dispatchedMs === null).slice(0, 3),
        }),
      );
      if (lanes.includes('vote')) {
        const visitor = await get<Page>(pages(target.id));
        const post = visitor.posts[0]!;
        expect(post.id).toBe(target.firstPost.id);
        expect(post).not.toHaveProperty('viewerReaction');
        expect(post.reactions.upvote ?? 0).toBe(0);
        expect(post.reactions.downvote ?? 0).toBe(0);
      }
    };
    for (const lane of all) await phase(lane, [lane]);
    await phase('concentrated votes', ['forum', 'vote']);
    await phase('unrelated votes', ['forum', 'vote'], { otherVotes: true });
    await phase('shared', all);
    await phase('independent', all, { split: true });
    await phase('shared release', all, { release: true });
    await phase('independent release', all, { release: true, split: true });
    await first.withdraw();
    await separateReading.resume();
    for (const { phase, rows } of history) {
      expect(
        rows.filter((row) => row.error !== undefined || row.completedMs === null),
        phase,
      ).toEqual([]);
    }
  } finally {
    await driver.close();
  }
}, 540_000);
