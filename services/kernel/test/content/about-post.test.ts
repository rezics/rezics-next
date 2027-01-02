import { expect, test } from 'bun:test';
import { allowedWebsiteScope } from '@rezics/auth-contract';
import { ABOUT_POST } from '@rezics/definitions/about-post';
import { fromPlainText, withDocumentIds } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { prepareAboutText } from '../../src/content/adapters/about-text.ts';
import { composeContentFeed } from '../../src/composition/content.ts';
import {
  prepareFeedRecommendations,
  readFeedIntroductionPins,
} from '../../src/content/adapters/feed-recommendations.ts';
import type { FeedItem } from '../../src/content/contract/feed.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { citedValue, createListPresentationFixture } from '../semantic/support/list-presentation-fixture.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator, nativeWebsiteCredentials } from './support/native-system.ts';
import { createMediaStorage } from './support/storage.ts';
import { reserveAvailableImage } from './thread-transaction-atomicity-fixture.ts';
import { postPublicationFixture, type PublicationPost } from './support/post-publication-fixture.ts';

test('Home keeps Book credits when a tag is hidden and never borrows another Book’s spoiler level', async () => {
  const f = await createListPresentationFixture();
  try {
    const author = await f.create('schema:Person', {}, { en: 'Writer' });
    const coast = await f.create('skos:Concept', {}, { en: 'Coast', fr: 'Côte' });
    const ending = await f.create('skos:Concept', {}, { en: 'Ending', fr: 'Fin' });
    const book = await f.create(
      'schema:Book',
      { 'schema:author': author },
      { en: 'The shore' },
      {
        'schema:keywords': [
          citedValue('schema:keywords', coast),
          {
            ...citedValue('schema:keywords', ending),
            qualifiers: [citedValue('rezics:spoilerLevel', { amount: '+1', unit: '1' }, false)],
          },
        ],
      },
    );
    const other = await f.create('schema:Book', { 'schema:keywords': ending });
    const type = 'schema:Book';
    const cards = [book, other].map((id): FeedItem => ({
      id: `following:semantic:${id}`,
      source: 'following',
      key: { owner: 'semantic', id, kind: type, route: routeOf(id)! },
      occurredAt: null,
      summary: { id, type, types: [type], label: null, creativeWork: true, cover: null },
      destination: { kind: 'subject', id, title: null },
    }));
    const prepare = async () => {
      const deps = await f.deps('reader');
      return prepareFeedRecommendations(
        { ...deps, contentAccess: realmAwareContentAccess(deps.access), clock: () => new Date() },
        composeContentFeed(),
        cards,
        deps.actor,
        ['fr'],
        deps.deadline,
        (error) => {
          throw error;
        },
      );
    };
    const byline = [{ id: author, label: { value: 'Writer', language: 'en' } }];
    const first = await (await prepare())!(cards);
    expect(first[0]!.summary).toHaveProperty('authors', byline);
    expect(first[0]!.summary).toHaveProperty('bookTags', [{ id: coast, label: { value: 'Côte', language: 'fr' } }]);
    expect(first[1]!.summary).toHaveProperty('bookTags', [{ id: ending, label: { value: 'Fin', language: 'fr' } }]);
    await f.hide(coast);
    const current = await (await prepare())!(first);
    expect(current[0]!.summary).not.toHaveProperty('bookTags');
    expect(current[0]!.summary).toHaveProperty('authors', byline);
  } finally {
    await f.close();
  }
}, 120_000);

test('a game release can introduce itself with a reviewed paragraph or photos from the exact selected revision', async () => {
  const native = await postPublicationFixture();
  const storage = createMediaStorage();
  try {
    const { kernel, actors } = native.system;
    const global = { id: GLOBAL_CONTEXT, route: 0 };
    const grantor = nativeOperator(native.system);
    await grantAccountActions(kernel, grantor, global, actors.author.actor.accountId, ['statement:propose']);
    await grantAccountActions(kernel, grantor, global, actors.other.actor.accountId, [
      'context:accept',
      'context:adopt',
    ]);
    // The released Game Release type has no Thing or CreativeWork ancestor.
    const type = 'wd:Q20631656';
    const { subject } = await native.command('/v1/subjects', { type, labels: { en: 'Harbour' } });
    const { subject: book } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Harbour' },
      descriptions: { en: 'A book with the same name' },
    });
    const path = `/v1/subjects/${subject.id}`;
    const propose = (post: PublicationPost, status = 201) => {
      const text = `/posts/${post.id}/revisions/${post.revisionId}`;
      const source = {
        property: { id: 'schema:url' },
        value: { type: 'value', content: 'https://content.test/en' + text },
      };
      const statement = {
        property: { id: ABOUT_POST },
        value: { type: 'value', content: { language: 'en', text } },
        references: [{ parts: [source] }],
      };
      return native.command(`${path}/candidates`, { statement }, status);
    };
    const selected = async () => {
      const answer = await native.call('GET', path, undefined, { anonymous: true });
      expect(answer.status).toBe(200);
      return (answer.value.subject.statements[ABOUT_POST] ?? []).map((row: { id: string }) => row.id);
    };
    const review = async (suffix: string, body: unknown, status = 200) => {
      const answer = await native.call('POST', path + suffix, body, { other: true });
      expect(answer.status, JSON.stringify(answer.value)).toBe(status);
      return answer.value;
    };
    const accept = (id: string) => review(`/candidates/${id}:accept`, { context: GLOBAL_CONTEXT, expected_head: null });
    const adopt = (ids: string[], expected_head: number | null, status = 200) =>
      review(
        ':adopt',
        {
          context: GLOBAL_CONTEXT,
          property: ABOUT_POST,
          mode: 'replace',
          selection: ids.map((candidate) => ({ candidate, rank: 'normal' })),
          expected_head,
        },
        status,
      );

    const unrelated = await native.thread();
    await propose(unrelated.firstPost, 400);
    const { thread } = await native.command('/v1/threads', {
      title: 'Introduction',
      body: fromPlainText('A harbour guide'),
      licence: 'MIT',
      subjectIds: [subject.id],
      placeId: native.realm.realmId,
      visibility: 'draft',
    });
    await propose(thread.firstPost, 400);
    const first = await native.revise(thread.firstPost, {
      visibility: 'published',
      subjectIds: [subject.id],
      body: fromPlainText('A harbour guide'),
    });
    expect(first.status).toBe(200);
    const old = (await propose(first.value.post)).candidate;
    await accept(old);
    expect(await selected()).toEqual([]);
    await adopt([old], null);
    const uploader = await nativeWebsiteCredentials(native.system).issue({
      accountId: actors.author.actor.accountId,
      scopes: [...native.system.actions.keys()].filter(allowedWebsiteScope),
    });
    const { id: photo } = await reserveAvailableImage(native.system, kernel, uploader, uploader, thread.id, storage);
    const second = await native.revise(first.value.post, {
      body: {
        ...fromPlainText('', 'blocks'),
        doc: withDocumentIds({
          type: 'doc',
          content: [{ type: 'image', attrs: { src: photo, alt: 'Harbour entrance' } }],
        }),
      },
      mediaIds: [photo],
      subjectIds: [subject.id],
    });
    expect(second.status).toBe(200);
    // A newer illustrated head must not supply the earlier selection with its picture.
    const id = subject.id as string;
    const card: Extract<FeedItem, { source: 'discovery'; destination: { kind: 'subject' } }> = {
      id: `discovery:semantic:${id}`,
      source: 'discovery',
      key: { owner: 'semantic', id, kind: type, route: routeOf(id)! },
      occurredAt: null,
      summary: {
        id,
        type,
        types: [type],
        label: null,
        creativeWork: false,
        cover: null,
      },
      destination: { kind: 'subject', id, title: null },
    };
    const { access, routeKey } = native.system;
    const deps = {
      pool: native.pool,
      access,
      routeKey,
      contentAccess: realmAwareContentAccess(access),
      clock: () => new Date(),
    };
    const capabilities = composeContentFeed();
    const candidates = () =>
      readFeedIntroductionPins(deps, capabilities, [book.id, id], { kind: 'anonymous' }, ['en'], Date.now() + 30_000);
    const prepare = () =>
      prepareFeedRecommendations(
        deps,
        capabilities,
        [card],
        { kind: 'anonymous' },
        ['en'],
        Date.now() + 30_000,
        (error) => {
          throw error;
        },
      );
    const searchBody = () =>
      prepareAboutText(deps, capabilities, {
        ids: [book.id, id],
        actor: actors.author.actor,
        languages: ['zh-Hans'],
        deadline: Date.now() + 30_000,
        match: (run) => (run.includes('harbour') ? run : undefined),
      });
    const revision = { postId: first.value.post.id, revisionId: first.value.post.revisionId };
    // Only the selected old revision supplies prose, even to the author of the current head.
    expect([...(await (await searchBody())!.finish())]).toEqual([
      [id, { language: 'en', ...revision, excerpt: 'A harbour guide' }],
    ]);
    expect([...(await candidates())]).toEqual([[id, { language: 'en', ...revision }]]);
    const finish = await prepare();
    const [recommendation] = await finish!([card]);
    expect(recommendation?.summary).toHaveProperty('about', { language: 'en', text: 'A harbour guide', revision });
    expect(recommendation?.destination).toEqual(card.destination);
    const next = (await propose(second.value.post)).candidate;
    await accept(next);
    expect((await adopt([old, next], 1, 400)).errors).toContainEqual({
      pointer: '/selection/1/candidate',
      code: 'invalid_format',
    });
    expect(await selected()).toEqual([old]);
    const inFlight = await prepare();
    const searching = await searchBody();
    await adopt([next], 1);
    await expect(searching!.finish()).rejects.toMatchObject({ code: 'semantic_not_ready' });
    expect(await searchBody()).toBeUndefined();
    // Both revisions are public, yet the old recommendation lost its placement before publication.
    const [changed] = await inFlight!([card]);
    expect(changed?.summary).not.toHaveProperty('about');
    expect(await selected()).toEqual([next]);
    card.summary.description = { language: 'en', value: 'A harbour release' };
    const illustrated = await prepare();
    const [photoCard] = await illustrated!([card]);
    expect(photoCard?.summary).toMatchObject({
      about: {
        language: 'en',
        revision: { postId: first.value.post.id, revisionId: second.value.post.revisionId },
        photos: [{ image: { id: photo, containerId: thread.id }, alt: 'Harbour entrance' }],
      },
    });
    expect(photoCard?.summary).toHaveProperty('description', card.summary.description);
    expect(photoCard?.summary).not.toHaveProperty('about.text');
    // Withdrawing the selected Post after photo projection excludes it even before editors clear the slot.
    const removing = await prepare();
    await native.command(`/v1/threads/${thread.id}:takeDown`, { reason: 'Withdraw this introduction' }, 200);
    expect((await removing!([photoCard!]))[0]?.summary).not.toHaveProperty('about');
    expect((await candidates()).size).toBe(0);
    await adopt([], 2);
    expect(await selected()).toEqual([]);
  } finally {
    storage.close();
    await native.close();
  }
}, 180_000);

test('a curator pins a public Post independently of list membership and can remove it after withdrawal', async () => {
  const native = await postPublicationFixture();
  try {
    const { kernel, actors } = native.system;
    for (const viewer of [actors.author, actors.other])
      await grantAccountActions(kernel, nativeOperator(native.system), PLATFORM_RESOURCE, viewer.actor.accountId, [
        'gate:collections',
      ]);
    const { collection } = await native.command('/v1/collections', {
      title: 'Field reports',
      description: 'Follow the research voyage',
      visibility: 'public',
    });
    const path = '/v1/collections/' + collection.id;
    const detail = async (editor = false) => {
      const result = await native.call('GET', path + (editor ? '?ownerManagement=true' : ''), undefined, {
        other: !editor,
      });
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value.collection;
    };
    const patch = (revision: number, introduction: unknown, status = 200) =>
      native.command(path, { revision, introduction }, status, 'PATCH');
    const { id, firstPost } = await native.thread('draft');
    const pin = (post: PublicationPost) => ({ postId: post.id, revisionId: post.revisionId, language: 'en' });
    await patch(1, { about: pin(firstPost) }, 404);
    await patch(1, { description: fromPlainText('No uploads', 'blocks') }, 400);
    await patch(1, { description: fromPlainText('海'.repeat(22_000)) }, 400);

    const published = await native.revise(firstPost, { visibility: 'published' });
    expect(published.status).toBe(200);
    const about = pin(published.value.post);
    const description = fromPlainText('Begin with the arrival.\nThen watch the interviews.');
    const body = { revision: 1, introduction: { about, description } };
    const key = crypto.randomUUID();
    const receipt = await native.call('PATCH', path, body, { key });
    expect(receipt.status).toBe(200);
    expect(receipt.value.collection).not.toHaveProperty('introduction');
    expect(
      (await native.revise(published.value.post, { body: fromPlainText('Newer draft of the guide') })).status,
    ).toBe(200);
    await native.command(path, { revision: 2, title: 'The voyage' }, 200, 'PATCH');
    expect(await detail()).toMatchObject({
      description: 'Follow the research voyage',
      introduction: { description, about },
    });
    const history = await native.call('GET', path + '/metadata-history/2');
    expect(history.value.changedFields).toEqual(['introduction']);
    expect(JSON.stringify(history.value)).not.toContain(about.postId);
    const directory = await native.call('GET', '/v1/collections?curatorAccountId=' + actors.author.actor.accountId);
    expect(directory.value.collections.find((entry: { id: string }) => entry.id === collection.id)).toMatchObject({
      id: collection.id,
    });
    expect(JSON.stringify(directory.value)).not.toContain(about.postId);

    await native.command('/v1/threads/' + id + ':takeDown', { reason: 'Withdraw the guide' }, 200);
    expect((await detail()).introduction).toEqual({ description, about: null });
    expect((await native.call('PATCH', path, body, { key })).value).toEqual(receipt.value);
    await patch(3, { description: null });
    expect(await detail()).not.toHaveProperty('introduction');
    expect((await detail(true)).introduction).toEqual({ description: null, about: null, aboutUnavailable: true });
    await patch(3, { about: null }, 409);
    await patch(4, { about: null });
    expect(await detail(true)).not.toHaveProperty('introduction');
  } finally {
    await native.close();
  }
}, 180_000);
