import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { readRealmCategoryIdentity } from '../../src/community/realm-category-identity.ts';
import { createFeedActivityStore, type ActivityRef } from '../../src/content/feed-activity.ts';
import type { FeedActivityTarget } from '../../src/content/feed-activity-target.ts';
import type { FeedPage } from '../../src/content/feed-contract.ts';
import { bootstrapFollowCountTargets } from '../../src/library/adapters/follow-count-bootstrap.ts';
import {
  requireFollowCountHealth,
  sampleFollowCountHealthPage,
} from '../../src/library/adapters/follow-count-health.ts';
import { bootstrapFollowCountOwner } from '../../src/library/adapters/follow-count-source.ts';
import { deliverFollowCount } from '../../src/library/adapters/follow-count-target.ts';
import { FollowCountUnavailableError } from '../../src/library/contract/index.ts';
import { installIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap-install.ts';
import {
  bindNativeLibraryFixture,
  createNativeLibraryWorkClient,
} from '../library/support/native-library-fixture-binding.ts';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { startUserCasesWorker } from './support/user-cases-fixtures.ts';

test('Following delivers first-published discussions through current Subject and Realm category reasons', async () => {
  const world = await createReactionRelayBase();
  let worker: Awaited<ReturnType<typeof startUserCasesWorker>> | undefined;
  let countClient: Awaited<ReturnType<typeof createNativeLibraryWorkClient>> | undefined;
  let restoreLibrary: (() => void) | undefined;
  try {
    const staff = { bearer: world.governance.bearer, expectedStatus: 200 };
    await world.command('POST', '/v1/platform/exposure/personal_library:open', undefined, staff);
    const createSubject = async (type: string, title: string) => {
      const { subject } = await world.command<{ subject: { id: string } }>('POST', '/v1/subjects', {
        type,
        labels: { en: title },
      });
      return subject;
    };
    const character = await createSubject('wd:Q95074', 'Discussed Character');
    const protagonist = await createSubject('wd:Q95074', 'The train conductor');
    const book = await createSubject('schema:Book', 'The night train');
    const film = await createSubject('schema:Movie', 'The night train adaptation');
    const concept = world.conceptId;
    const viewer = { bearer: world.other.bearer, expectedStatus: 200 };
    const pool = world.system.database.pool;
    restoreLibrary = bindNativeLibraryFixture({ pool, routeKey: world.system.routeKey });
    countClient = await createNativeLibraryWorkClient(pool);
    const counts = { pool, client: countClient };
    await installIdentityEpochBootstrap(pool);
    const follow = async (targetType: 'subject' | 'realm_category', targetId: string) => {
      await world.command('PUT', `/v1/follows/${targetId}`, undefined, viewer);
      await deliverFollowCount(counts, { accountId: world.other.accountId, targetType, targetId });
    };
    const accounts = await pool.query<{ account_id: string }>(
      "SELECT account_id FROM access.account WHERE state <> 'deleted'",
    );
    for (const { account_id } of accounts.rows)
      expect((await bootstrapFollowCountOwner(counts, account_id)).complete).toBe(true);
    for (const id of [character.id, concept]) await follow('subject', id);

    // Prepare the fresh fixture with the production coverage and health operations before fanout starts.
    const homes = await pool.query<{ partition_no: number }>(
      'SELECT partition_no FROM library.follow_count_partition ORDER BY partition_no',
    );
    for (let offset = 0; offset < homes.rows.length; offset += 128) {
      const partitions = homes.rows.slice(offset, offset + 128).map(({ partition_no }) => partition_no);
      const pending = await sampleFollowCountHealthPage(counts, partitions);
      for (const partition of pending) {
        while (!(await bootstrapFollowCountTargets(counts, partition)).complete) {}
      }
      if (pending.length) expect(await sampleFollowCountHealthPage(counts, pending)).toEqual([]);
    }
    const store = createFeedActivityStore({ pool, tokens: world.system.tokenKeys, clock: () => new Date() });
    const inventory = (type: FeedActivityTarget['type'], id: string) =>
      store.pageTargetActivity({ type, id }, {}, Date.now() + 5_000).then(({ activities }) => activities);
    async function until<T>(read: () => Promise<T>, ready: (value: T) => boolean): Promise<T> {
      const deadline = Date.now() + 60_000;
      let value = await read();
      while (!ready(value) && Date.now() < deadline) {
        await Bun.sleep(100);
        value = await read();
      }
      expect(ready(value), worker?.diagnostics()).toBe(true);
      return value;
    }

    worker = await startUserCasesWorker(world.system, 'feed-subject-publication');
    await until(async () => {
      try {
        await requireFollowCountHealth(pool, Date.now() + 5_000);
        return true;
      } catch (error) {
        if (error instanceof FollowCountUnavailableError) return false;
        throw error;
      }
    }, Boolean);
    const { realm } = await world.command<{ realm: { realmId: string } }>(
      'GET',
      `/v1/realms/${world.mainTarget.realmId}`,
      undefined,
      viewer,
    );
    const open = async (title: string, visibility: 'draft' | 'published', subjectIds: string[]) => {
      const { thread } = await world.command<{ thread: { id: string; firstPost: { id: string; revisionId: string } } }>(
        'POST',
        '/v1/threads',
        {
          title,
          visibility,
          subjectIds,
          placeId: world.mainTarget.realmId,
          licence: 'MIT',
          body: fromPlainText(title),
        },
      );
      return thread;
    };
    const has = (activities: readonly ActivityRef[], id: string) => activities.some(({ object }) => object.id === id);
    const draft = await open('Opening saved as draft', 'draft', [concept]);
    // The Realm still receives the creation candidate. Its arrival also proves the draft event was processed.
    await until(
      () => inventory('realm', realm.realmId),
      (activities) => has(activities, draft.id),
    );
    expect(has(await inventory('subject', concept), draft.id)).toBe(false);

    const direct = await open('Opening published directly', 'published', [character.id, concept]);
    const publishedText = 'Published draft\n' + 'The train has left the harbour. '.repeat(8).trim();
    const makePublic = { visibility: 'published', subjectIds: [character.id], body: fromPlainText(publishedText) };
    const path = `/v1/posts/${draft.firstPost.id}/revisions`;
    const publication = {
      key: randomUUID(),
      headers: { 'if-match': JSON.stringify(draft.firstPost.revisionId) },
      expectedStatus: 200,
    };
    const published = await world.command<{ post: { revisionId: string } }>('POST', path, makePublic, publication);
    const replay = await world.command<{ post: { revisionId: string } }>('POST', path, makePublic, publication);
    expect(replay.post.revisionId).toBe(published.post.revisionId);

    const current = await until(
      () => inventory('subject', character.id),
      (activities) => has(activities, direct.id) && has(activities, draft.id),
    );
    expect(current.map(({ object }) => object.id).sort()).toEqual([direct.id, draft.id].sort());
    const following = () =>
      world.command<FeedPage>('GET', '/v1/feedItems?stream=following&kind=thread', undefined, viewer);
    const page = await until(following, ({ feedItems }) => feedItems.some(({ key }) => key.id === draft.id));
    expect(page.feedItems.map(({ key }) => key.id).sort()).toEqual([direct.id, draft.id].sort());
    expect(page.feedItems.find(({ key }) => key.id === draft.id)?.summary).toMatchObject({
      excerpt: publishedText,
      revision: { postId: draft.firstPost.id, revisionId: published.post.revisionId },
    });

    // Adding the Concept after first publication does not start a new Following activity.
    await world.command(
      'POST',
      path,
      { ...makePublic, subjectIds: [character.id, concept] },
      {
        headers: { 'if-match': JSON.stringify(published.post.revisionId) },
        expectedStatus: 200,
      },
    );
    const { post: reply } = await world.command<{ post: { id: string } }>('POST', `/v1/threads/${draft.id}/posts`, {
      licence: 'MIT',
      body: fromPlainText('Reply uses ordinary Following delivery'),
    });
    const conceptActivity = await until(
      () => inventory('subject', concept),
      (activities) => has(activities, reply.id),
    );
    expect(conceptActivity.map(({ object }) => [object.kind, object.id])).toEqual([
      ['post', reply.id],
      ['thread', direct.id],
    ]);

    await world.command('DELETE', `/v1/follows/${character.id}`, undefined, viewer);
    expect((await following()).feedItems.map(({ key }) => key.id)).toEqual([direct.id]);

    const realmId = world.mainTarget.realmId;
    const category = await readRealmCategoryIdentity(pool, realmId, 'characters', Date.now() + 5_000);
    expect(category?.realmId).toBe(realmId);
    const categoryId = category!.id;
    await follow('realm_category', categoryId);
    expect(await inventory('realm_category', categoryId)).toEqual([]);
    const adopt = async (subjectId: string, place = realmId) => {
      const { publication } = await world.command<{ publication: { publicationId: string } }>(
        'POST',
        `/v1/realms/${place}/publications`,
        { subjectId },
      );
      return publication.publicationId;
    };
    const withdraw = (subjectId: string, publicationId: string) =>
      world.command('POST', `/v1/realms/${realmId}/publications/${subjectId}:withdraw`, undefined, {
        headers: { 'if-match': JSON.stringify(publicationId) },
        expectedStatus: 200,
      });
    const adoption = await adopt(character.id);
    const categoryThread = await open('Publication for the Characters category', 'published', [character.id]);
    const categoryPage = await until(following, ({ feedItems }) =>
      feedItems.some(({ key }) => key.id === categoryThread.id),
    );
    expect(categoryPage.feedItems.map(({ key }) => key.id)).toEqual([categoryThread.id, direct.id]);
    expect((await inventory('realm_category', categoryId)).map(({ object }) => object.id)).toEqual([categoryThread.id]);

    await withdraw(character.id, adoption);
    expect((await following()).feedItems.map(({ key }) => key.id)).toEqual([direct.id]);
    expect(has(await inventory('realm_category', categoryId), categoryThread.id)).toBe(true);

    // Isolate the category reasons from the viewer's last direct subscription.
    await world.command('DELETE', `/v1/follows/${concept}`, undefined, viewer);
    const works = await readRealmCategoryIdentity(pool, realmId, 'works', Date.now() + 5_000);
    const concepts = await readRealmCategoryIdentity(pool, realmId, 'concepts', Date.now() + 5_000);
    if (!works || !concepts) throw new Error('Configured Realm is missing its Works or Concepts category');
    const categoryIds = [categoryId, works.id, concepts.id];
    expect(new Set(categoryIds).size).toBe(3);
    await follow('realm_category', works.id);
    await follow('realm_category', concepts.id);
    const otherRealm = await world.createRealmTarget('Other catalogue', 'public');
    await adopt(concept, otherRealm.realmId);
    await adopt(world.schemeId);
    const bookHead = await adopt(book.id);
    const filmHead = await adopt(film.id);
    const adaptation = await open('From book to film', 'published', [
      book.id,
      film.id,
      concept,
      world.schemeId,
      character.id,
    ]);
    // Subject inventory follows all category inserts for this event, so absence here is conclusive.
    await until(
      () => inventory('subject', book.id),
      (activities) => has(activities, adaptation.id),
    );
    const categoryThreads = async (id: string) =>
      (await inventory('realm_category', id)).map(({ object }) => object.id);
    expect(await categoryThreads(works.id)).toEqual([adaptation.id]);
    expect(await categoryThreads(concepts.id)).toEqual([]);
    expect(await categoryThreads(categoryId)).toEqual([categoryThread.id]);

    const conceptHead = await adopt(concept);
    const characterHead = await adopt(protagonist.id);
    const mixed = await open('The conductor across adaptations', 'published', [
      protagonist.id,
      book.id,
      film.id,
      concept,
    ]);
    const inbox = async () =>
      (await store.pageFollowingActivity(world.other.accountId, {}, Date.now() + 5_000)).activities;
    const reasons = (activities: readonly ActivityRef[], threadId: string) =>
      activities
        .filter(({ object, target }) => object.id === threadId && target.type === 'realm_category')
        .map(({ target }) => target.id)
        .sort();
    const delivered = await until(
      inbox,
      (activities) => reasons(activities, mixed.id).length === 3 && has(activities, adaptation.id),
    );
    expect(reasons(delivered, adaptation.id)).toEqual([works.id]);
    expect(reasons(delivered, mixed.id)).toEqual([...categoryIds].sort());
    expect(await categoryThreads(works.id)).toEqual([mixed.id, adaptation.id]);
    expect(await categoryThreads(concepts.id)).toEqual([mixed.id]);
    expect(await categoryThreads(categoryId)).toEqual([mixed.id, categoryThread.id]);

    const visible = async () => (await following()).feedItems.map(({ key }) => key.id);
    expect(await visible()).toEqual([mixed.id, adaptation.id]);
    // Split all three reasons across independent native pages. Consume even
    // empty pages until the inbox itself says there is no next raw position.
    const single = '/v1/feedItems?stream=following&kind=thread&limit=1';
    const throughEnd: string[] = [];
    let cursor: string | null = null;
    for (let turn = 0; turn <= delivered.length; turn++) {
      const path = cursor ? single + '&cursor=' + encodeURIComponent(cursor) : single;
      const page: FeedPage = await world.command<FeedPage>('GET', path, undefined, viewer);
      throughEnd.push(...page.feedItems.map(({ key }) => key.id));
      cursor = page.next;
      if (!cursor) break;
    }
    expect(cursor).toBeNull();
    expect(throughEnd).toEqual([mixed.id, adaptation.id]);
    await withdraw(book.id, bookHead);
    expect(await visible()).toEqual([mixed.id, adaptation.id]);
    // The Concept adopted after the first opening cannot substitute for a withdrawn Works reason.
    await withdraw(film.id, filmHead);
    expect(await visible()).toEqual([mixed.id]);
    await withdraw(protagonist.id, characterHead);
    expect(await visible()).toEqual([mixed.id]);
    await withdraw(concept, conceptHead);
    expect(await visible()).toEqual([]);
    expect(reasons(await inbox(), mixed.id)).toEqual([...categoryIds].sort());
  } finally {
    try {
      await worker?.stop();
    } finally {
      try {
        await countClient?.close();
      } finally {
        restoreLibrary?.();
        await world.system.close();
      }
    }
  }
}, 180_000);
