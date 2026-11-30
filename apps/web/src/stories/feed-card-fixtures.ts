import { storyPostPhotos } from './post-photo-fixtures';
import { storyViewerId } from '../kernel/fake/identities';
import { admittedFeedWorkId, type HomeWorkLibraryProjection } from '../features/feed/home-work-library/contract';
import type { FeedItem, FeedPage } from '../features/pages/home-feed-read';
import { book, bookAuthor, bookSparse, bookSummary } from '../kernel/fixtures/book-showcase';
import { reviewBooks, reviewCover } from '../kernel/fixtures/collection-showcase';
import { discoveryCollectionCard } from '../kernel/fake/discovery-collection-card';
import { homeFeedStoryPage } from '../kernel/fake/home-feed-stories';

const id = (number: number) => `0193f100-0000-7000-8000-${String(number).padStart(12, '0')}`;
const createdAt = '2026-11-02T08:30:00.000Z';
const lastActivityAt = '2026-11-03T10:15:00.000Z';
const unavailableLibraryOccurrence = 'discovery:work-library-unavailable';
export const cardStoryWatermark = { epoch: 1, position: '19' };
const author = { displayName: 'Mira Sato', handle: 'mira_sato', avatar: null };
const portrait = {
  media: '0193d000-0000-7000-8000-000000000071',
  width: 480,
  height: 600,
  placeholder: { thumbhash: '', color: '#764d44' },
  variants: [
    { format: 'webp' as const, width: 160 },
    { format: 'webp' as const, width: 320 },
  ],
  focalPoint: null,
  // CC0 profile illustration from the people-reading fixture. Feed avatars carry no credit field value.
  credit: null,
};

// Both linked fixture art sets are CC0. The feed contract uses a closed obligation vocabulary.
function cc0Cover(cover: ReturnType<typeof bookSummary>['cover']) {
  return cover && { ...cover, credit: cover.credit && { ...cover.credit, obligations: [] } };
}

function subject(
  subjectId: string,
  locale: string,
): Extract<FeedItem, { source: 'discovery'; destination: { kind: 'subject' } }> {
  const summary = bookSummary(subjectId, locale);
  return {
    id: `discovery:subject:${subjectId}`,
    source: 'discovery',
    key: { owner: 'semantic', kind: summary.type, route: 4660, id: subjectId },
    destination: { kind: 'subject', id: subjectId, title: summary.label.value },
    occurredAt: null,
    summary: {
      ...summary,
      cover: cc0Cover(summary.cover),
      subjectReactions: {
        target: { targetKind: 'subject', targetId: subjectId },
        counts: { state: 'available', values: { upvote: 23, downvote: 2, love: 3 }, asOf: cardStoryWatermark },
        viewer: { state: 'available', kind: null },
        action: 'allowed',
      },
    },
  };
}

function collection(covered: boolean): FeedItem {
  const collectionId = id(covered ? 3 : 4);
  const title = covered ? 'The Harbour Library' : 'City walks in print';
  const description = covered
    ? 'Novels, atlases and field notes from towns along the coast.'
    : 'Short books to take on a long walk through the city.';
  return {
    id: `discovery:collection:${collectionId}`,
    source: 'discovery',
    key: { owner: 'commerce', kind: 'collection', route: 4660, id: collectionId },
    destination: { kind: 'collection', id: collectionId, title },
    occurredAt: null,
    summary: {
      id: collectionId,
      title,
      description,
      card: {
        ...discoveryCollectionCard({ id: collectionId, title, description }),
        ...(covered && {
          cover: cc0Cover(reviewCover(reviewBooks[0]!)),
          coverSource: 'owner',
          presentationKind: 'schema:Book',
          presentationKindSource: 'owner',
        }),
        curator: { state: 'available', id: id(5), label: author.displayName, destination: '/@mira_sato' },
        preview: covered
          ? {
              state: 'available',
              members: [
                {
                  id: id(33),
                  subject: {
                    id: book.id,
                    type: 'schema:Book',
                    types: ['schema:Book'],
                    label: { value: book.label, language: 'en' },
                  },
                },
              ],
              partial: false,
              truncated: false,
            }
          : { state: 'empty' },
      },
    },
  };
}

function account(hasPortrait: boolean): FeedItem {
  const accountId = id(hasPortrait ? 5 : 6);
  const displayName = hasPortrait ? author.displayName : 'Lantern Quay Press';
  return {
    id: `discovery:account:${accountId}`,
    source: 'discovery',
    key: { owner: 'accounts', kind: 'account', route: 4660, id: accountId },
    destination: { kind: 'account', id: accountId, title: displayName },
    occurredAt: null,
    summary: {
      id: accountId,
      displayName,
      handle: hasPortrait ? author.handle : 'lantern_quay',
      accountKind: hasPortrait ? 'actor' : 'organization',
      automated: false,
      operatorId: null,
      verifiedAgent: null,
      avatar: hasPortrait ? portrait : null,
    },
  };
}

const discussions = {
  discussion: {
    threadId: id(7),
    title: 'Which map would you unfold first?',
    excerpt:
      'The endpapers show the same harbour at two different tides. Did anyone else start there before reading the first chapter?',
  },
  activity: {
    threadId: id(8),
    title: 'What are you reading this week?',
    excerpt: 'Leave a line from the book beside your bed, and tell us what drew you to it.',
  },
  long: {
    threadId: id(9),
    title:
      'A reader’s atlas of harbours, borrowed days and the names we give a coastline — 海港をめぐる読書と地図の長い往復書簡',
    excerpt:
      'I followed the maps in the endpapers and found a different coastline in every edition.\n海岸線をたどるうちに、見落としていた地名が少しずつ読めるようになりました。\nThe annotations continue across languages, from an old tide table in the margins to a handwritten index in the last chapter.\nWhich edition preserves the crossings most clearly?',
  },
  photos: {
    threadId: id(27),
    title: 'An afternoon along the South Rim',
    excerpt:
      'Three views of the canyon from Desert View. The river disappeared behind a ridge each time I stepped away from the rim.',
  },
};

function discussion(variant: keyof typeof discussions): FeedItem {
  const { threadId, title, excerpt } = discussions[variant];
  const activity = variant === 'activity';
  const target = { targetKind: 'thread' as const, targetId: threadId };
  return {
    id: `following:thread:${threadId}`,
    source: 'following',
    occurredAt: createdAt,
    key: { owner: 'content', kind: 'thread', route: 4660, id: threadId },
    destination: { kind: 'thread', id: threadId, title },
    summary: {
      id: threadId,
      kind: 'discussion',
      title,
      createdAt,
      author: { ...author, avatar: portrait },
      ...(variant === 'photos' && { photos: storyPostPhotos(id(28)) }),
      excerpt,
      reactionTarget: target,
      reactions: { upvote: 18, downvote: 1, like: 4 },
      viewerReaction: null,
      reactionAdvice: { target, state: 'current', allowed: ['upvote', 'downvote', 'like', 'love'] },
      conversationActivity: {
        state: 'current',
        cohort: 'public',
        count: { kind: activity ? 'lower-bound' : 'exact', value: activity ? 120 : 6 },
        lastActivityAt,
      },
    },
  };
}

function reply(spoiler: boolean, photo = false): FeedItem {
  const postId = id(photo ? 29 : spoiler ? 11 : 10);
  const { threadId, title } = photo ? discussions.photos : discussions.discussion;
  const target = { targetKind: 'post' as const, targetId: postId };
  return {
    id: `following:post:${postId}`,
    source: 'following',
    occurredAt: lastActivityAt,
    key: { owner: 'content', kind: 'post', route: 4660, id: postId },
    destination: { kind: 'post', id: postId, postId, threadId, title },
    summary: {
      id: postId,
      threadId,
      title,
      createdAt: lastActivityAt,
      author: { displayName: 'Elian Vale', handle: 'elian', avatar: null },
      ...(photo && { photos: storyPostPhotos(postId).slice(0, 1) }),
      excerpt: photo
        ? 'Here is the overlook on the east side. You can see the river between the red cliffs.'
        : 'I went back to the map when the ferry changed course. The shape of the bay finally made sense.',
      reactionTarget: target,
      reactions: { upvote: 9, like: 2 },
      viewerReaction: null,
      reactionAdvice: { target, state: 'current', allowed: ['upvote', 'downvote', 'like'] },
      ...(spoiler && {
        parentContext: {
          kind: 'reply',
          parent: {
            state: 'available',
            id: id(20),
            revisionId: id(21),
            createdAt,
            author: null,
            language: 'en',
            excerpt: 'The ferryman drew the second map himself, after the harbour was abandoned.',
            spoiler: true,
          },
        },
      }),
    },
  };
}

function review(locale: string): Extract<FeedItem, { source: 'following'; destination: { kind: 'thread' } }> {
  const reviewId = id(12);
  const title = 'Reading the coastline between the lines';
  const target = { targetKind: 'thread' as const, targetId: reviewId };
  return {
    id: `following:review:${reviewId}`,
    source: 'following',
    occurredAt: createdAt,
    key: { owner: 'content', kind: 'thread', route: 4660, id: reviewId },
    destination: { kind: 'thread', id: reviewId, title },
    summary: {
      id: reviewId,
      kind: 'review',
      title,
      createdAt,
      author,
      excerpt:
        'Each chapter starts like a field note, then slips into a memory. The quietest crossing was the one I kept thinking about afterward.',
      reviewContext: {
        target: {
          state: 'available',
          subject: { id: book.id, kind: 'schema:Book', label: bookSummary(book.id, locale).label },
        },
        citation: {
          state: 'available',
          question: {
            id: id(31),
            revision: 1,
            label: 'How vivid is the setting?',
            grain: 'work',
            scale: { min: 0, max: 20, displayStep: 1 },
          },
          units: 17,
          voteRevision: 1,
        },
      },
      reactionTarget: target,
      reactions: { upvote: 34, downvote: 2, insightful: 5 },
      viewerReaction: null,
      reactionAdvice: { target, state: 'current', allowed: ['upvote', 'downvote', 'insightful'] },
    },
  };
}

function photoReview(): FeedItem {
  const reviewId = id(30);
  const title = 'A field guide at the canyon rim';
  const target = { targetKind: 'thread' as const, targetId: reviewId };
  const photos = storyPostPhotos(id(32)).slice(0, 1);
  return {
    id: `discovery:review:${reviewId}`,
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'content', kind: 'review', route: 4660, id: reviewId },
    destination: { kind: 'thread', id: reviewId, title },
    summary: {
      id: reviewId,
      kind: 'review',
      title,
      author,
      excerpt: 'The guide’s contour drawings made more sense when I could follow the river below the lookout.',
      photos,
      subject: { id: id(35), title: 'A Walker’s Field Guide to the South Rim' },
      reactionTarget: target,
      reactions: { upvote: 11, like: 2 },
      viewerReaction: null,
      reactionAdvice: { target, state: 'current', allowed: ['upvote', 'downvote', 'like'] },
    },
  };
}

function space(): FeedItem {
  const spaceId = id(15);
  const title = 'The reading room';
  const address = 'harbour-reading-room';
  return {
    id: `discovery:space:${spaceId}`,
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'content', kind: 'space', route: 4660, id: spaceId },
    destination: { kind: 'space', id: spaceId, title, address },
    summary: {
      id: spaceId,
      title,
      address,
      summary: 'Monthly reading notes and conversations about books from the coast.',
      realm: { id: id(16), title: 'The Harbour Library' },
    },
  };
}

/** Every entry is an independent example of an installed Home destination or rendering condition. */
export function feedCardCatalogue(locale: string) {
  const continued = homeFeedStoryPage(locale, true, 'mixed').feedItems.find((item) => item.source === 'continue')!;
  return {
    workWithCover: subject(book.id, locale),
    workLibraryUnavailable: { ...subject(book.id, locale), id: unavailableLibraryOccurrence },
    workWithoutCover: subject(bookSparse.id, locale),
    catalogueSubject: subject(bookAuthor.id, locale),
    collection: collection(true),
    collectionWithoutCover: collection(false),
    account: account(true),
    accountWithoutAvatar: account(false),
    discussion: discussion('discussion'),
    reply: reply(false),
    spoilerReply: reply(true),
    review: review(locale),
    conversationActivity: discussion('activity'),
    continueReading: continued,
    space: space(),
    longContent: discussion('long'),
    discussionWithPhotos: discussion('photos'),
    replyWithPhoto: reply(false, true),
    reviewWithPhoto: photoReview(),
    followingSubject: {
      ...subject(bookSparse.id, locale),
      id: `following:subject:${bookSparse.id}`,
      source: 'following',
      occurredAt: lastActivityAt,
    },
    followingCollection: homeFeedStoryPage(locale, true, 'following').feedItems.find(
      (item) => item.destination.kind === 'collection',
    )!,
  } satisfies Record<string, FeedItem>;
}

export type FeedCardStoryCase = keyof ReturnType<typeof feedCardCatalogue>;

export function feedCardStoryPage(cases: readonly FeedCardStoryCase[], locale: string): FeedPage {
  const catalogue = feedCardCatalogue(locale);
  return {
    asOf: lastActivityAt,
    reactionsAsOf: cardStoryWatermark,
    next: null,
    sources: { discovery: 'ready', following: 'ready', continue: 'ready' },
    feedItems: cases.map((name) => catalogue[name]),
  };
}

export function feedCardStoryLibrary(page: FeedPage, locale: string): HomeWorkLibraryProjection {
  return {
    scope: { reader: storyViewerId, credentialEpoch: '1', source: 'home', observation: page.asOf, locale, route: '/' },
    lease: { isCurrent: () => true, snapshot: () => 0, subscribe: () => () => {} },
    page: {
      state: 'ready',
      rows: page.feedItems.flatMap((item) => {
        const subjectId = admittedFeedWorkId(item);
        if (!subjectId) return [];
        const unavailable = item.id === unavailableLibraryOccurrence;
        return [
          {
            rowKey: item.id,
            subjectId,
            entry: unavailable
              ? { state: 'unavailable' }
              : { state: 'present', value: { subjectId, state: 'reading', revision: 1 } },
            score: unavailable
              ? { state: 'unavailable' }
              : { state: 'present', value: { reader: storyViewerId, kind: 'ready', units: 16 } },
            actions: { state: 'current', allowed: [] },
          },
        ];
      }),
    },
  };
}
