import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import {
  createRealmSubjectCandidates,
  projectRealmSubjectIdentity,
} from '../../src/content/realm-subject-candidates.ts';
import { createRealmSubjectCensus } from '../../src/content/realm-subject-census.ts';
import {
  createRealmSubjectLifecycle,
  projectRealmSubjectIdentityMappings,
} from '../../src/content/realm-subject-lifecycle.ts';
import writeOpening from '../../src/content/realm-subject-opening-write.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { observeSql } from './support/sql-observer.ts';

const deadline = () => Date.now() + 60_000;
const zero = '00000000-0000-0000-0000-000000000000';

test.serial(
  'a full opening and its replacement use bounded batches and resume after a failed second write',
  async () => {
    const world = await realmBoardWorld();
    try {
      const { pool, admin } = world.db;
      const realm = world.realm.realmId as string;
      const lifecycle = createRealmSubjectLifecycle({
        pool,
        readIdentityMappings: readTestRealmSubjectIdentityMappings,
      });
      const store = createRealmSubjectCandidates(pool);
      // Unresolved but routable originals exercise null mappings and signed deltas across 128 homes.
      const originals = [world.conceptId, ...Array.from({ length: 127 }, (_, i) => newId(16 * i))];
      const { thread } = await world.checked('POST', '/v1/threads', {
        placeId: realm,
        subjectIds: originals,
        title: 'Wide opening',
        body: fromPlainText('Initial links.'),
        licence: 'MIT',
        visibility: 'published',
      });
      const state = async () =>
        (
          await admin.query<{ original_id: string; active: boolean; published: string }>(
            `SELECT original_id,active,thread_published_at::text AS published
           FROM content.realm_subject_candidate WHERE route=$1 AND realm_id=$2 AND thread_id=$3 ORDER BY original_id`,
            [routeOf(realm), realm, thread.id],
          )
        ).rows;
      const trace = observeSql(pool);
      try {
        expect(await lifecycle.repairPage()).toEqual({ examined: 1, failures: 0 });
        expect(trace.records.filter((row) => row.statement === writeOpening.sql)).toHaveLength(2);
        expect(trace.records.length).toBeLessThan(160);
        const first = await state();
        expect(first.map((row) => row.original_id)).toEqual(originals.toSorted());
        expect(await store.observe(realm, deadline())).toMatchObject({ unresolved: '127', revision: '129' });

        const replacements = Array.from({ length: 128 }, (_, i) => newId(16 * (i + 128)));
        await world.checked(
          'POST',
          `/v1/posts/${thread.firstPost.id}/revisions`,
          { body: fromPlainText('Replacement links.'), licence: 'MIT', subjectIds: replacements },
          200,
          { headers: { 'if-match': JSON.stringify(thread.firstPost.revisionId) } },
        );
        trace.armFault({
          match: { statement: writeOpening.sql, occurrence: 2 },
          boundary: 'after',
          error: new Error('Interrupt after the second set write, before generation accounting'),
        });
        expect(await lifecycle.repairPage()).toEqual({ examined: 1, failures: 1 });
        const interrupted = await state();
        const unresolved = interrupted.filter((row) => row.active && row.original_id !== world.conceptId).length;
        expect((await store.observe(realm, deadline()))?.unresolved).toBe(String(unresolved));
        expect(await lifecycle.repairPage()).toEqual({ examined: 1, failures: 0 });
        expect(await lifecycle.repairPage()).toEqual({ examined: 0, failures: 0 });
        const last = await state();
        expect(last.filter((row) => row.active).map((row) => row.original_id)).toEqual(replacements.toSorted());
        expect(last.filter((row) => !row.active).map((row) => row.original_id)).toEqual(originals.toSorted());
        expect(last.every((row) => row.published === first[0]!.published)).toBe(true);
        expect(await store.observe(realm, deadline())).toMatchObject({ unresolved: '128', revision: '387' });
      } finally {
        await trace.close();
      }
    } finally {
      await world.close();
    }
  },
  120_000,
);

test.serial(
  'identity work between opening links preserves the next census and live writes and rejects stale mappings',
  async () => {
    const world = await realmBoardWorld();
    try {
      const { pool, admin } = world.db;
      const realm = world.realm.realmId as string;
      const other = await world.subject('skos:Concept', world.schemeId);
      const { thread } = await world.checked('POST', '/v1/threads', {
        placeId: realm,
        subjectId: world.conceptId,
        subjectIds: [other],
        title: 'Two linked subjects',
        body: fromPlainText('The opening links both.'),
        licence: 'MIT',
        visibility: 'published',
      });
      const threadId = thread.id as string;
      const route = routeOf(threadId)!;
      const store = createRealmSubjectCandidates(pool);
      const links = () => store.thread(realm, threadId, null, deadline());
      const coverage = () => store.observe(realm, deadline());
      let reads = 0;
      const census = createRealmSubjectCensus(pool, async (_, ids) =>
        ids.map((id) =>
          projectRealmSubjectIdentity(
            ++reads === 1
              ? { state: 'absent' }
              : { state: 'mapped', original: id, terminal: id, epoch: 9007199254740993n },
          ),
        ),
      );
      const cut = await census.capture(route, deadline());
      await census.step(route, deadline());
      const initial = await census.observe(route, deadline());
      const fenced = createRealmSubjectCensus(pool, async () =>
        projectRealmSubjectIdentityMappings([{ state: 'unavailable', reason: 'bootstrap' }]),
      );
      await expect(fenced.step(route, deadline())).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect(await census.observe(route, deadline())).toEqual(initial);
      expect(await links()).toEqual([]);
      // An identity event can pass this key before its first insertion.
      await expect(census.step(route, deadline())).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect(await census.observe(route, deadline())).toEqual(initial);
      expect((await coverage())?.unresolved).toBe('1');
      await census.step(route, deadline());
      expect((await coverage())?.unresolved).toBe('0');
      const first = (await links())[0]!;
      const original = first.original;
      const sibling = original === other ? world.conceptId : other;
      const identityRoute = routeOf(original)!;
      const snapshot = async () =>
        (await store.byOriginal(original, { route: -1, realm: zero, thread: zero }, deadline()))[0]!;
      async function ticket(position: string, subject = original) {
        const eventId = crypto.randomUUID();
        await admin.query(
          `INSERT INTO content.realm_subject_identity_work
           (route,source_partition,source_epoch,source_position,event_id,original_id) VALUES ($1,$2,1,$3,$4,$5)`,
          [identityRoute, partitionOf(identityRoute), position, eventId, subject],
        );
        return eventId;
      }
      async function progress(eventId: string) {
        const { rows } = await admin.query(
          `SELECT after_thread_id,complete FROM content.realm_subject_identity_work
           WHERE route=$1 AND event_id=$2`,
          [identityRoute, eventId],
        );
        return rows[0];
      }

      // The native home advances beyond the opening without changing its links.
      await world.checked('POST', `/v1/threads/${threadId}/posts`, {
        body: fromPlainText('Later reply.'),
        licence: 'MIT',
      });
      const redirect = { terminal: sibling, identityEpoch: '2' };
      const repair = createRealmSubjectLifecycle({ pool, readIdentityMappings: async () => [redirect] });
      // A blocked key cannot strand its neighbour or lose a bit of the native position.
      const unrelated = await ticket('9007199254740992', newId(identityRoute));
      const baseline = await ticket('9007199254740993');
      const pending = createRealmSubjectLifecycle({
        pool,
        readIdentityMappings: async () =>
          projectRealmSubjectIdentityMappings([{ state: 'pending', original, job: { jobId: baseline, epoch: 2n } }]),
      });
      await expect(pending.repairIdentityPage(deadline())).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect(await snapshot()).toMatchObject(first);
      expect(await pending.repairIdentityPage(deadline())).toBe(true);
      expect(await progress(unrelated)).toMatchObject({ complete: true });
      expect(await progress(baseline)).toEqual({ after_thread_id: zero, complete: false });
      expect(await repair.repairIdentityPage(deadline())).toBe(true);
      expect(await snapshot()).toMatchObject({
        ...first,
        ...redirect,
        live: false,
        epoch: cut.epoch,
        position: cut.position,
        discussionType: 'skos:Concept',
      });
      // Another worker can finish the exact cursor without revisiting the first mapping.
      expect(await progress(baseline)).toEqual({ after_thread_id: threadId, complete: false });
      expect(await pending.repairIdentityPage(deadline())).toBe(true);
      expect(await progress(baseline)).toMatchObject({ complete: true });
      expect(await repair.repairIdentityPage(deadline())).toBe(false);
      // A second producer finishes the same ordinal before the slower read returns.
      const delayed = createRealmSubjectCensus(pool, async () => {
        await census.step(route, deadline());
        return [{ terminal: original, identityEpoch: '1' }];
      });
      await expect(delayed.step(route, deadline())).rejects.toMatchObject({ code: 'dependency_unavailable' });
      const second = (await links()).find((row) => row.original === sibling)!;
      expect(second).toMatchObject({ terminal: sibling, identityEpoch: '9007199254740993' });

      expect(await store.fence(realm, threadId, cut, deadline())).toBe(true);
      await store.write({ ...first, discussionType: null }, cut, 'live', deadline(), await snapshot());
      const stale = await snapshot();
      const live = await ticket('9007199254740994');
      const raced = createRealmSubjectLifecycle({
        pool,
        async readIdentityMappings() {
          await store.repairIdentity(stale, { ...redirect, discussionType: 'skos:Concept' }, deadline());
          return [{ terminal: original, identityEpoch: '9007199254740994' }];
        },
      });
      await expect(raced.repairIdentityPage(deadline())).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect(await progress(live)).toEqual({ after_thread_id: zero, complete: false });
      expect(await snapshot()).toMatchObject({ ...redirect, live: true, position: cut.position });
      const current = await coverage();
      expect(await repair.repairIdentityPage(deadline())).toBe(true);
      expect(await progress(live)).toEqual({ after_thread_id: threadId, complete: false });
      await repair.repairIdentityPage(deadline());
      expect(await coverage()).toEqual(current);
      expect(await store.write({ ...second, discussionType: 'skos:Concept' }, cut, 'live', deadline())).toBe(true);

      const beforeRemoval = await snapshot();
      const removal = { epoch: cut.epoch, position: (BigInt(cut.position) + 1n).toString() };
      await store.fence(realm, threadId, removal, deadline());
      await store.write({ ...first, active: false, discussionType: null }, removal, 'live', deadline(), beforeRemoval);
      const removed = await coverage();
      await expect(
        store.repairIdentity(beforeRemoval, { terminal: null, identityEpoch: null, discussionType: null }, deadline()),
      ).rejects.toMatchObject({ code: 'dependency_unavailable' });
      expect((await snapshot()).active).toBe(false);
      // A withdrawn association no longer depends on the retired Subject's availability.
      const withdrawn = await ticket('9007199254740995');
      expect(await pending.repairIdentityPage(deadline())).toBe(true);
      expect(await progress(withdrawn)).toEqual({ after_thread_id: threadId, complete: false });
      await pending.repairIdentityPage(deadline());
      expect(await progress(withdrawn)).toMatchObject({ complete: true });
      expect(await coverage()).toEqual(removed);
    } finally {
      await world.close();
    }
  },
  120_000,
);
