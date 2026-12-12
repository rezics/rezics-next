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
import { expectedChoices, scheduledVote, type Choice } from './support/scheduled-votes.ts';
import { settleJourneyEffects } from './support/settle-journey-effects.ts';
import { sharedSubjectClient } from './support/shared-subject.ts';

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
    const { member, outsider, subjectOwner } = people;
    const { get, prepare, author } = sharedSubjectClient(driver, people);
    const { primary, other, article, parallel, foreign, first, separateReading, next, unrelated } = await prepare();
    console.info('shared-subject-ready', 'saved reading and exact replay');
    const { observer, system } = communityFixtureRuntime();
    const pool = system.database.pool;
    const history: { phase: string; rows: Observation[] }[] = [];
    const pages = (thread: string) => `/v1/threads/${thread}/posts?limit=20`;
    const feed = async () => {
      const list = await get<FeedPage>('/v1/feedItems?stream=following&kind=thread&limit=20', member);
      expect(list.sources.following).toBe('ready');
      for (const topic of [article, parallel])
        expect(list.feedItems.filter((item) => item.key.id === topic.id)).toHaveLength(1);
      expect(list.feedItems.some((item) => item.key.id === foreign.id)).toBe(false);
    };
    const posts = async (topic: typeof article) => {
      const page = await get<Page>(pages(topic.id));
      expect(page.posts[0]!.id).toBe(topic.firstPost.id);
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
    const voters = [member, outsider];
    const choices = new Map<string, (Choice | undefined)[]>();
    const vote = async (target: typeof article, index: number) => {
      const actor = voters[index % voters.length]!;
      const path = `/v1/posts/${target.firstPost.id}/reaction`;
      const kind = scheduledVote(index, voters.length);
      const response = await driver.request({
        actor,
        path,
        method: kind === null ? 'DELETE' : 'PUT',
        key: JSON.stringify(crypto.randomUUID()),
        ...(kind === null ? {} : { body: { kind } }),
      });
      expect(response.status).toBe(kind === null ? 204 : 200);
      if (kind !== null) expect(await response.json()).toEqual({ kind });
      const ack = performance.now();
      const confirmed = await get<Page>(pages(target.id), actor);
      expect(confirmed.posts[0]?.id).toBe(target.firstPost.id);
      expect(confirmed.posts[0]?.viewerReaction).toBe(kind);
      return ack;
    };
    // The worker must have delivered the original thread before the clock starts.
    await settleJourneyEffects();
    await feed();
    await posts(article);
    await posts(parallel);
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
    const convergenceFailures: string[] = [];
    const phase = async (
      name: string,
      lanes: Lane[],
      options: { split?: boolean; otherVotes?: boolean; release?: boolean } = {},
    ) => {
      const topic = options.split ? parallel : article;
      const target = options.split || options.otherVotes ? foreign : topic;
      // Different voters can run concurrently. One person cannot check a choice they already replaced.
      // Include that person's full wait in the original arrival time and record each network start.
      const priorVote = new Map<number, Promise<void>>();
      const voteSteps: { index: number; queuedMs: number; ackMs: number; readbackMs: number }[] = [];
      const pair = options.split ? other : primary;
      const reading = options.split ? separateReading : first;
      const plan: Journey[] = [];
      const lag: Record<string, number> = {};
      // Four arrivals per second per lane. Two voters alternate for two full cycles each.
      for (let i = 0; i < 12; i++) {
        const dueMs = i * 250;
        const enqueue = (lane: Lane, action: string, run: Journey['run']) => {
          if (lanes.includes(lane)) plan.push({ name: action, dueMs, budgetMs: 250, run });
        };
        enqueue('forum', i % 2 ? 'posts' : 'following', i % 2 ? () => posts(topic) : feed);
        enqueue('wiki', i % 2 ? 'links' : 'entry', i % 2 ? () => links(pair) : () => wiki(pair));
        enqueue('reading', i % 2 ? 'resume' : 'chapter', i % 2 ? reading.resume : reading.read);
        enqueue('vote', 'vote', () => {
          const voter = i % voters.length;
          const arrived = performance.now();
          const attempt = (priorVote.get(voter) ?? Promise.resolve()).then(async () => {
            const sent = performance.now();
            const ack = await vote(target, i);
            voteSteps.push({
              index: i,
              queuedMs: sent - arrived,
              ackMs: ack - sent,
              readbackMs: performance.now() - ack,
            });
          });
          priorVote.set(
            voter,
            attempt.catch(() => {}),
          );
          return attempt;
        });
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
            const { post } = await author<{ post: { id: string } }>(`/v1/threads/${topic.id}/posts`, {
              body: fromPlainText('Which source supports this reading?'),
              licence: 'CC0-1.0',
            });
            const ack = performance.now();
            expect((await get<Page>(pages(topic.id), member)).posts.some((row) => row.id === post.id)).toBe(true);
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
          voteSteps,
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
        // Check the settled total against the real voters. A skipped clear leaves a choice.
        // Charge these extra observations outside both the arrival window and the worker drain.
        const checkStart = performance.now();
        const statements = observer.records.length;
        const expected = expectedChoices(rows, choices.get(target.id) ?? voters.map(() => null));
        choices.set(target.id, expected);
        const read = async (actor?: (typeof voters)[number]) => {
          const visitor = await get<Page>(pages(target.id), actor);
          const post = visitor.posts[0]!;
          expect(post.id).toBe(target.firstPost.id);
          return post;
        };
        const checks = await Promise.allSettled([...voters.map((actor) => read(actor)), read()]);
        let failure: string | null = 'private readback';
        try {
          const confirmed: Choice[] = [];
          for (const [index, choice] of expected.entries()) {
            failure = 'private readback';
            const result = checks[index]!;
            if (result.status !== 'fulfilled') throw result.reason;
            const actual = result.value.viewerReaction;
            if (actual !== null && actual !== 'upvote' && actual !== 'downvote')
              throw new Error('Missing or unsupported personal vote');
            failure = 'private disagreement';
            if (choice !== undefined) expect(actual).toBe(choice);
            confirmed.push(actual);
          }
          choices.set(target.id, confirmed);
          failure = 'public readback';
          const visitor = checks[voters.length]!;
          if (visitor.status !== 'fulfilled') throw visitor.reason;
          failure = 'private choice in public response';
          expect(visitor.value).not.toHaveProperty('viewerReaction');
          failure = 'public disagreement';
          for (const kind of ['upvote', 'downvote'] as const)
            expect(visitor.value.reactions[kind] ?? 0).toBe(confirmed.filter((vote) => vote === kind).length);
          failure = null;
        } catch {
          // The original score still includes every failed or unissued action. Keep the next phase observable.
          convergenceFailures.push(`${name} (${failure})`);
        }
        console.info(
          'shared-vote-convergence',
          JSON.stringify({
            name,
            current: failure === null,
            failure,
            unknown: expected.filter((choice) => choice === undefined).length,
            checks: checks.length,
            rejected: checks.filter((check) => check.status === 'rejected').length,
            elapsedMs: performance.now() - checkStart,
            statements: observer.records.length - statements,
          }),
        );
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
    expect(convergenceFailures).toEqual([]);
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
