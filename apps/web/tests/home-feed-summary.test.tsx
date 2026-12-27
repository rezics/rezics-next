import { expect, mock, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContentItem } from '@rezics/ui/content-item';
import type { FeedItem, FeedPage } from '../src/features/pages/home-feed-read';
mock.module('cloudflare:workers', () => ({ env: {} }));
const { HomeFeed } = await import('../src/features/pages/home-feed');
const { homeFeedItemPresentation } = await import('../src/features/feed/home-feed-item');
const { homeFeedDestination } = await import('../src/features/pages/home-feed-destination');
const { discoveryCollectionCard } = await import('../src/kernel/fake/discovery-collection-card');
const { exactRevisionHref } = await import('../src/threads/exact-revision-href');
const { threadLocation } = await import('../src/threads/thread-href');
const { locales, setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');

function row(kind: 'thread' | 'post', identity = true): FeedItem {
  const id = '12345678-1234-1234-1234-123456789abc';
  return {
    id: 'activity:1',
    source: 'following',
    key: { owner: 'content', kind, route: 4660, id },
    occurredAt: '2026-11-03T00:00:00Z',
    summary: {
      id,
      kind: 'discussion',
      threadId: id,
      title: 'A discussion',
      createdAt: '2026-11-03T00:00:00Z',
      excerpt: 'Opening <script> & post text',
      ...(identity
        ? {
            author: {
              displayName: 'Current Reader',
              handle: 'reader',
              avatar: {
                media: '12345678-1234-1234-1234-123456789def',
                width: 96,
                height: 96,
                placeholder: { thumbhash: '', color: '#888888' },
                variants: [{ format: 'webp', width: 96 }],
                focalPoint: null,
                credit: null,
              },
            },
          }
        : {}),
    },
    destination:
      kind === 'thread'
        ? { kind, id, title: 'A discussion' }
        : { kind, id, threadId: id, postId: id, title: 'A discussion' },
  } as FeedItem;
}

test('Thread and post rows expose supplied identity beside the primary destination without reads', () => {
  for (const kind of ['thread', 'post'] as const) {
    const presentation = homeFeedItemPresentation(row(kind), 'en');
    const html = renderToStaticMarkup(<ContentItem {...presentation} />);
    expect(html).toContain('Current Reader');
    expect(html).toContain('@reader');
    expect(html).toContain('/media/12345678-1234-1234-1234-123456789def/webp-96');
    expect(html).toContain('href="/en/@reader"');
    expect(presentation.href).toContain('/threads/');
    if (kind === 'post') expect(presentation.href).toContain('#post-');
    expect(html).toContain('Opening &lt;script&gt; &amp; post text');
    expect(html).not.toContain('<script>');
    const omitted = row(kind, false);
    delete (omitted.summary as { excerpt?: string }).excerpt;
    const hidden = renderToStaticMarkup(<ContentItem {...homeFeedItemPresentation(omitted, 'en')} />);
    expect(hidden).not.toContain('Current Reader');
    expect(hidden).not.toContain('/@');
    expect(hidden).not.toContain('Opening');
  }
});

test('Home names each affected lane while keeping the current row and recovery controls', () => {
  const options = { locale: 'en' } as const;
  const page: FeedPage = {
    feedItems: [row('thread')],
    next: 'exact-next',
    asOf: '2026-11-03T00:00:00Z',
    sources: { discovery: 'preparing', following: 'unavailable', continue: 'not_requested' },
  };
  const html = renderToStaticMarkup(
    <HomeFeed result={{ state: 'ready', page }} signedIn locale="en" onRetry={() => {}} onNext={() => {}} />,
  );
  expect(html).toContain(m.home_feed_source_preparing({ source: m.home_feed_discovery({}, options) }, options));
  expect(html).toContain(m.home_feed_source_unavailable({ source: m.home_feed_following({}, options) }, options));
  expect(html).not.toContain('data-home-feed-source-status="continue"');
  expect(html).toContain('A discussion');
  expect(html).toContain(m.home_feed_retry_page({}, options));
  expect(html).toContain(m.home_feed_more({}, options));
});

const collectionId = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba2';
const reviewId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b3';
const realmId = '01a1a000-0000-7000-8000-000000000811';
const reviewedSubjectId = '12345678-1234-1234-1234-123456789abd';
const questionId = '12345678-1234-1234-1234-123456789abe';
const parentId = '12345678-1234-1234-1234-123456789abf';
const parentRevisionId = '12345678-1234-1234-1234-123456789ab0';

function collectionRow(source: 'following' | 'discovery' = 'following'): FeedItem {
  const title = 'Books I come back to';
  const summary = { id: collectionId, title, description: 'Short novels.' };
  const row = {
    id: `activity:${collectionId}`,
    occurredAt: '2026-11-03T00:00:00Z',
    destination: { kind: 'collection', id: collectionId, title } as const,
  };
  if (source === 'discovery')
    return {
      ...row,
      source,
      key: { owner: 'commerce', kind: 'collection', route: 4660, id: collectionId },
      summary: { ...summary, card: discoveryCollectionCard(summary) },
    };
  return {
    ...row,
    source,
    key: { owner: 'library', kind: 'collection', route: 4660, id: collectionId },
    summary: {
      ...summary,
      curator: { state: 'unavailable', reason: 'native_projection' },
      presentationKind: null,
      presentationKindSource: 'mixed',
      cover: null,
      coverSource: 'none',
    },
  };
}

function reviewRow(): FeedItem {
  return {
    id: `activity:${reviewId}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: 4660, id: reviewId },
    occurredAt: '2026-11-03T00:00:00Z',
    summary: {
      id: reviewId,
      kind: 'review',
      title: 'A careful reread',
      createdAt: '2026-11-03T00:00:00Z',
      excerpt: 'The opening holds.',
      reviewContext: {
        target: {
          state: 'available',
          subject: {
            id: reviewedSubjectId,
            kind: 'schema:Book',
            label: { value: 'The reviewed edition', language: 'en' },
          },
        },
        citation: {
          state: 'available',
          question: {
            id: questionId,
            revision: 7,
            label: 'Does the ending hold up?',
            grain: 'work',
            scale: { min: 0, max: 10, displayStep: 1 },
          },
          units: 8,
          voteRevision: 5,
        },
      },
    },
    destination: { kind: 'thread', id: reviewId, title: 'A careful reread' },
  } as FeedItem;
}

function postWithParent(parent: unknown): FeedItem {
  const item = row('post');
  return {
    ...item,
    summary: { ...item.summary, parentContext: { kind: 'reply', parent } },
  } as FeedItem;
}

type ReviewSummary = Extract<FeedItem['summary'], { reviewContext?: unknown }>;
function reviewWithCitation(citation: NonNullable<ReviewSummary['reviewContext']>['citation']): FeedItem {
  const item = reviewRow();
  return {
    ...item,
    summary: {
      ...item.summary,
      reviewContext: {
        target: {
          state: 'available',
          subject: {
            id: reviewedSubjectId,
            kind: 'schema:Book',
            label: { value: 'The reviewed edition', language: 'en' },
          },
        },
        citation,
      },
    },
  } as FeedItem;
}

function realmRow(): FeedItem {
  return {
    id: `discovery:community:${realmId}`,
    source: 'discovery',
    key: { owner: 'community', kind: 'realm', route: 0, id: realmId },
    occurredAt: null,
    summary: {
      id: realmId,
      title: 'Home Reading Room',
      address: 'home-reading-room',
      summary: 'A quiet room.',
    },
    destination: { kind: 'realm', id: realmId, title: 'Home Reading Room', address: 'home-reading-room' },
  };
}

test('Collection, review and Realm rows keep native identity and omit missing enrichment', () => {
  const collection = homeFeedItemPresentation(collectionRow(), 'en');
  const review = homeFeedItemPresentation(reviewRow(), 'en');
  const realm = homeFeedItemPresentation(realmRow(), 'en');
  expect(homeFeedDestination(collectionRow(), 'en')).toBe(`/en/collections/${collectionId}`);
  expect(homeFeedDestination(collectionRow('discovery'), 'en')).toBe(`/en/collections/${collectionId}`);
  expect(review.href).toContain(`/en/threads/${reviewId}`);
  expect(review.href).not.toContain('/subjects/');
  expect(homeFeedDestination(realmRow(), 'en')).toBe('/en/realms/by-address/home-reading-room');
  const html = [collection, review, realm].map((item) => renderToStaticMarkup(<ContentItem {...item} />));
  expect(html[0]).toContain('Collection');
  expect(html[0]).toContain('Books I come back to');
  expect(html[0]).toContain('Short novels.');
  expect(html[0]).not.toContain('Current Reader');
  expect(html[1]).toContain('Review');
  expect(html[1]).toContain('A careful reread');
  expect(html[1]).toContain('The reviewed edition');
  expect(html[1]).toContain('Does the ending hold up?');
  expect(html[1]).toContain(questionId);
  expect(html[1]).toContain('8/10');
  expect(html[2]).toContain(m.library_following_kind_realm({}, { locale: 'en' }));
  expect(html[2]).toContain('Home Reading Room');
  expect(html[2]).toContain('>home-reading-room<');
  expect(html[2]).toContain('A quiet room.');
  expect(html[2]).toContain('href="/en/realms/by-address/home-reading-room"');
  expect(collection.visual).toBeUndefined();
  expect(review.visual).toBeUndefined();
  expect(realm.visual).toBeUndefined();
  const page: FeedPage = {
    feedItems: [collectionRow(), reviewRow(), realmRow()],
    next: 'opaque-continuation',
    asOf: '2026-11-03T00:00:00.000Z',
    sources: { discovery: 'ready', following: 'ready', continue: 'not_requested' },
  };
  const list = renderToStaticMarkup(<HomeFeed result={{ state: 'ready', page }} locale="en" />);
  expect(list.indexOf('Books I come back to')).toBeLessThan(list.indexOf('A careful reread'));
  expect(list.indexOf('A careful reread')).toBeLessThan(list.indexOf('Home Reading Room'));
  expect(list).toContain('data-feed-has-next="true"');
  for (const locale of locales) {
    setLocale(locale, { reload: false });
    const labeled = renderToStaticMarkup(<ContentItem {...homeFeedItemPresentation(reviewRow(), locale)} />);
    expect(labeled).toContain(m.home_feed_kind_review({}, { locale }));
    expect(labeled).toContain('A careful reread');
  }
  setLocale('en', { reload: false });
});

test('Home review and reply cards keep current citation and immediate-parent identities exact', () => {
  const review = renderToStaticMarkup(<ContentItem {...homeFeedItemPresentation(reviewRow(), 'en')} />);
  expect(review).toContain('data-feed-card-reviewed-subject');
  expect(review).toContain(`href="/en/subjects/${reviewedSubjectId}/`);
  expect(review).toContain(`data-question-id="${questionId}"`);
  expect(review).toContain('data-question-revision="7"');
  expect(review).toContain('data-units="8"');

  const absentHtml = renderToStaticMarkup(
    <ContentItem {...homeFeedItemPresentation(reviewWithCitation({ state: 'absent' }), 'en')} />,
  );
  expect(absentHtml).toContain('data-feed-card-reviewed-subject');
  expect(absentHtml).not.toContain('data-feed-review-citation');
  expect(absentHtml).not.toContain(m.post_history_score_concealed({}, { locale: 'en' }));
  expect(absentHtml).not.toContain(questionId);

  const withheldHtml = renderToStaticMarkup(
    <ContentItem {...homeFeedItemPresentation(reviewWithCitation({ state: 'withheld' }), 'en')} />,
  );
  expect(withheldHtml).toContain(m.post_history_score_concealed({}, { locale: 'en' }));
  expect(withheldHtml).not.toContain(questionId);

  const threadId = '12345678-1234-1234-1234-123456789abc';
  const thread = { id: threadId, title: 'A discussion' };
  const available = renderToStaticMarkup(
    <ContentItem
      {...homeFeedItemPresentation(
        postWithParent({
          state: 'available',
          id: parentId,
          revisionId: parentRevisionId,
          createdAt: '2026-11-03T00:00:00Z',
          author: { id: '12345678-1234-1234-1234-123456789ab1', displayName: 'Current Parent', handle: 'parent' },
          excerpt: 'Hidden parent spoiler',
          language: 'ja',
          spoiler: true,
        }),
        'en',
      )}
    />,
  );
  expect(available).toContain(`href="${threadLocation('en', thread, undefined, parentId)}"`);
  expect(available).toContain(`href="${exactRevisionHref({ postId: parentId, revisionId: parentRevisionId }, 'en')}"`);
  expect(available).toContain('Current Parent');
  expect(available).toContain('/en/@parent');
  expect(available).toContain('Japanese');
  expect(available).toContain(`data-feed-card-parent-revision="${parentRevisionId}"`);
  expect(available).toContain('data-state="concealed"');
  expect(available).toMatch(
    /data-slot="spoiler-blur-content"[^>]*aria-hidden="true"[^>]*inert[^>]*><p[^>]*><bdi>Hidden parent spoiler<\/bdi>/,
  );

  const removed = renderToStaticMarkup(
    <ContentItem {...homeFeedItemPresentation(postWithParent({ state: 'removed', id: parentId }), 'en')} />,
  );
  expect(removed).toContain(m.thread_reply_parent_deleted({}, { locale: 'en' }));
  expect(removed).toContain(`href="${threadLocation('en', thread, undefined, parentId)}"`);

  const concealed = renderToStaticMarkup(
    <ContentItem {...homeFeedItemPresentation(postWithParent({ state: 'withheld' }), 'en')} />,
  );
  expect(concealed).toContain(m.thread_reply_parent_unavailable({}, { locale: 'en' }));
  expect(concealed).not.toContain(parentId);
  expect(concealed).not.toContain('Current Parent');
  expect(concealed).not.toContain('Hidden parent spoiler');
});

test('a work opening keeps the separate disclosed synopsis available for tuning', async () => {
  const { feedCardText, feedTuningText } = await import('../src/features/feed/card-presentation');
  const id = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba2';
  const work: FeedItem = {
    id: 'discovery:semantic:' + id,
    source: 'discovery',
    key: { owner: 'semantic', id, route: 417, kind: 'schema:Book' },
    destination: { kind: 'subject', id, title: 'Book' },
    occurredAt: null,
    summary: {
      id,
      type: 'schema:Book',
      types: ['schema:Book'],
      creativeWork: true,
      cover: null,
      label: { language: 'zh', value: 'Book' },
      description: { language: 'zh', value: '二次元' },
      about: {
        language: 'zh',
        text: '编辑推荐',
        revision: { postId: crypto.randomUUID(), revisionId: crypto.randomUUID() },
      },
    },
  };
  expect(feedCardText(work)).toBe('编辑推荐');
  expect(feedTuningText(work)).toContain('二次元');
  expect(feedTuningText(work)).toContain('编辑推荐');
});
