import { recordedProgressPresentation } from './library-progress-labels';
import { storyFollowPoint } from './follow-point';
import * as v from 'valibot';
import { isEnabledContentVote } from '@rezics/client';
import { storyAccountId } from './identities';
import type { HomeQuestion, HomeQuestionPage } from '../../features/pages/home-feed-questions';
import type { FeedItem, FeedPage } from '../../features/pages/home-feed-read';
import { interfaceDiscussionFeed, newestRealmDiscussions } from './realm-home-interface';
import { bookStoryEntry } from './book-showcase';
import {
  atlasIntroductionFor,
  ferryman,
  ferrymanIntroduction,
  ferryImage,
  book,
  bookAuthor,
  bookPublisher,
  bookCoauthor,
  bookLong,
  bookShort,
  bookCover,
  bookSubjectMap,
  bookSubjects,
  bookSummary,
} from '../fixtures/book-showcase';
import { BOOK_TAG_LIMIT } from '@rezics/filter';
import { atlasAboutBody, atlasAboutChinese } from '../fixtures/atlas-about';
import { littlePrinceRealm, littlePrinceSummary, littlePrinceWork } from './little-prince-readers';
import { classicBook, classicSummary } from '../fixtures/classic-books';
import { documentText, documentProse } from '@rezics/document';
import { communityAuthor, communityThread } from './subject-community';
import { cardReadingItems } from './feed-card-reading';
import { illustratedPost, readingExamples, shortIntroduction } from './feed-introductions';
import { QUESTION } from '../../ratings/question-ids';
import { homeRatingScale } from '../../features/feed/home-work-library/contract';
import { collectionReviewCard, collectionReviewIds } from './a-collection-review';
import { bookReviewMembers, readingGroupMembers, reviewDate } from '../fixtures/collection-showcase';
import { discoveryExample } from './search-discovery';
import type { DiscoveryKinds } from '../../search/discovery';
import type { FakeRoute } from '../fake-modules';
import home from '../recorded/home-page.json';
import thread from '../recorded/thread.json';
import collection from '../recorded/library-collection.json';
import entries from '../recorded/library-continue-entries.json';
import sessions from '../recorded/library-continue-progress-sessions.json';

export type HomeFeedStory =
  | 'mixed'
  | 'reservations'
  | 'first-interruption'
  | 'continuous'
  | 'arrivals'
  | 'reading'
  | 'reading-saved'
  | 'postcards'
  | 'portrait-reading'
  | 'illustrated-reading'
  | 'long-reading'
  | 'reading-repeated'
  | 'reading-group'
  | 'reading-unavailable'
  | 'reading-voted'
  | 'votes-unavailable'
  | 'review-omitted'
  | 'review-selected'
  | 'review-vote-lost'
  | 'review-vote-interrupted'
  | 'public-owners'
  | 'cards'
  | 'long-cards'
  | 'realm-discussion'
  | 'conversation-counts'
  | 'conversation-withheld'
  | 'partial'
  | 'preparing'
  | 'unavailable'
  | 'empty'
  | 'sparse'
  | 'following'
  | 'kinds-unavailable'
  | 'kinds-next'
  | 'space-selection'
  | 'space-unavailable'
  | 'space-identity-changed'
  | 'questions-selection'
  | 'question-lost'
  | 'question-retired'
  | 'questions-unavailable'
  | 'questions-next'
  | 'questions-sparse'
  | 'questions-same-input-retry'
  | 'questions-restart'
  | 'expired-page';
let selected: HomeFeedStory = 'mixed';
let homeActive = false;
type Vote = 'upvote' | 'downvote';
const votesByReader = new Map<string, Map<string, Vote>>();
const followsByReader = new Map<string, Set<string>>();
let revision = 1;

function featuredWork(story: HomeFeedStory) {
  if (story === 'illustrated-reading') return ferryman.id;
  return story === 'long-reading' ? bookLong.id : book.id;
}

function readingFixture(story: HomeFeedStory) {
  return (
    story === 'continuous' ||
    story === 'arrivals' ||
    story === 'reading' ||
    story === 'reading-saved' ||
    story === 'postcards' ||
    story === 'portrait-reading' ||
    story === 'illustrated-reading' ||
    story === 'long-reading' ||
    story === 'reading-repeated' ||
    story === 'reading-group' ||
    story === 'reading-unavailable' ||
    story === 'reading-voted' ||
    story === 'votes-unavailable' ||
    story === 'review-omitted' ||
    story === 'review-selected' ||
    story === 'review-vote-lost' ||
    story === 'review-vote-interrupted' ||
    story === 'cards' ||
    story === 'long-cards'
  );
}

function readerVotes() {
  const reader = storyAccountId();
  let votes = votesByReader.get(reader);
  if (!votes) {
    votes = new Map<string, Vote>();
    if (selected === 'reading-voted') votes.set(littlePrinceWork.id, 'upvote');
    if (selected === 'review-selected' || selected === 'review-vote-lost' || selected === 'review-vote-interrupted')
      votes.set(communityThread('review').id, 'upvote');
    votesByReader.set(reader, votes);
  }
  return votes;
}

// A second visit by the same reader changed the selection while the first document was frozen.
export function changeReviewVoteElsewhere(kind: Vote) {
  readerVotes().set(communityThread('review').id, kind);
  revision++;
}

function readerFollows() {
  const reader = storyAccountId();
  let follows = followsByReader.get(reader);
  if (!follows) {
    follows = new Set<string>([collectionReviewIds.books]);
    followsByReader.set(reader, follows);
  }
  return follows;
}

function readingVotes(id: string, personal: boolean, active: boolean) {
  const kind = personal && active ? (readerVotes().get(id) ?? null) : null;
  const counts =
    id === littlePrinceWork.id
      ? { upvote: 42, downvote: 1 }
      : id === book.id || id === bookLong.id
        ? { upvote: 17, downvote: 2 }
        : { upvote: 3, downvote: 0 };
  if (active)
    for (const votes of votesByReader.values()) {
      const vote = votes.get(id);
      if (vote) counts[vote]++;
    }
  return { kind, counts };
}

let interrupted = false;
let arrivalAt = 0;
let spaceReads = 0;
let questionCursorFailures = 0;
let heldFeed: { requests: URL[]; wait: Promise<void>; release: () => void } | undefined;

/** Hold requests at the feed route while an interaction inspects the applied page. */
export function holdHomeFeedRequest() {
  heldFeed?.release();
  let resume!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const held = {
    requests: [] as URL[],
    wait,
    release: () => {
      resume();
      if (heldFeed === held) heldFeed = undefined;
    },
  };
  heldFeed = held;
  return held;
}

export function selectHomeFeedStory(state: HomeFeedStory = 'mixed', active = true) {
  heldFeed?.release();
  selected = state;
  interrupted = false;
  arrivalAt = Date.now() + 30_000;
  votesByReader.clear();
  followsByReader.clear();
  revision = 1;
  spaceReads = 0;
  questionCursorFailures = 0;
  homeActive = active;
}

// Subject reads expose strings. Validate each credit obligation against the feed vocabulary.
const credit = v.object({
  rightsHolder: v.string(),
  via: v.object({ name: v.string(), url: v.string() }),
  license: v.string(),
  obligations: v.array(v.picklist(['cc:Attribution', 'cc:ShareAlike', 'cc:Notice', 'cc:SourceCode'])),
});

function readingCollection(locale: string, group: boolean): FeedItem {
  const card = group
    ? collectionReviewCard('readingGroup', readingGroupMembers(locale))
    : collectionReviewCard('books', bookReviewMembers(locale));
  const { id, title, description, cover } = card;
  return {
    id: `discovery:commerce:${id}`,
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'commerce', kind: 'collection', route: 0, id },
    summary: {
      id,
      title,
      description,
      card: { ...card, cover: cover && { ...cover, credit: v.parse(credit, cover.credit) } },
    },
    destination: { kind: 'collection', id, title },
  };
}

/** Home examples reuse the Book, Realm and thread route fixtures, including their real local destinations. */
function readingPage(
  locale: string,
  personal: boolean,
  state: HomeFeedStory,
  continued: Extract<FeedItem, { source: 'continue' }>,
): FeedPage {
  const active = state === selected && homeActive;
  const votes = (targetId: string) => {
    const target = { targetKind: 'subject' as const, targetId };
    if (state === 'votes-unavailable')
      return {
        target,
        counts: { state: 'unavailable' },
        viewer: { state: 'unavailable' },
        action: 'unavailable',
      } as const;
    const { kind, counts } = readingVotes(targetId, personal, active);
    return {
      target,
      counts: { state: 'available' as const, values: counts, asOf: null },
      ...(personal
        ? { viewer: { state: 'available' as const, kind }, action: 'allowed' as const }
        : { action: 'sign_in' as const }),
    };
  };
  function work(id: string): FeedItem {
    const { cover, ...summary } = bookSummary(id, locale, state === 'portrait-reading' ? 5 / 7 : 16 / 9);
    const authors = (id === bookShort.id || id === ferryman.id ? [bookAuthor] : [bookAuthor, bookCoauthor]).map(
      ({ id }) => ({
        id,
        label: bookSummary(id, locale).label,
      }),
    );
    const chinese = locale.startsWith('zh');
    const bookTags = bookSubjectMap
      .get(id)
      ?.statements['schema:keywords']?.flatMap(({ value }) => {
        if (value.type !== 'value' || typeof value.content !== 'string') return [];
        const topic = bookSubjectMap.get(value.content);
        if (topic?.type !== 'skos:Concept') return [];
        return [{ id: topic.id, label: bookSummary(topic.id, locale).label }];
      })
      .slice(0, Math.min(BOOK_TAG_LIMIT, 4 - authors.length));
    const about =
      id === book.id
        ? {
            language: chinese ? 'zh-Hans' : 'en',
            text: documentProse(chinese ? atlasAboutChinese : atlasAboutBody)
              .map((run) => run.text)
              .join('')
              .slice(0, chinese ? 290 : 600),
            truncated: true as const,
            revision: atlasIntroductionFor(locale),
          }
        : id === ferryman.id
          ? { language: 'en', revision: ferrymanIntroduction, photos: [ferryImage] }
          : shortIntroduction(id);
    return {
      id: `discovery:semantic:${id}`,
      source: 'discovery',
      occurredAt: null,
      key: { owner: 'semantic', kind: summary.type, route: Number.parseInt(id.slice(24, 28), 16), id },
      summary: {
        ...summary,
        authors,
        ...(bookTags?.length && { bookTags }),
        about,
        subjectReactions: votes(id),
        cover: cover && { ...cover, credit: v.parse(credit, cover.credit) },
      },
      destination: { kind: 'subject', id, title: summary.label.value },
    };
  }
  const review = communityThread('review');
  const citation = review.firstPost.voteCitation;
  const reviewVotes = readingVotes(review.id, personal, active);
  const reviewTarget = { targetKind: 'thread', targetId: review.id } as const;
  const reviewAdvice = personal
    ? ({ target: reviewTarget, state: 'current', allowed: ['upvote', 'downvote'] } as const)
    : ({ target: reviewTarget, state: 'sign_in' } as const);
  const realm = littlePrinceRealm;
  const featured = work(featuredWork(state));
  const shelf = readingCollection(locale, state === 'reading-group');
  const featuredEntry = state === 'reading-repeated' ? bookStoryEntry(featured.key.id) : undefined;
  const discovery: FeedItem[] = [
    featured,
    shelf,
    {
      id: `discovery:content:${review.id}`,
      source: 'discovery',
      occurredAt: null,
      key: { owner: 'content', kind: 'review', route: review.route, id: review.id },
      summary: {
        id: review.id,
        kind: 'review',
        ...(state === 'review-omitted'
          ? {}
          : {
              reactionTarget: reviewTarget,
              reactions: reviewVotes.counts,
              reactionAdvice: reviewAdvice,
              ...(personal ? { viewerReaction: reviewVotes.kind } : {}),
            }),
        title: review.title,
        author: { displayName: communityAuthor.displayName, handle: communityAuthor.handle },
        excerpt: documentText(review.firstPost.body),
        revision: { postId: review.firstPost.id, revisionId: review.firstPost.revisionId },
        subject: { id: continued.key.id, title: continued.destination.title },
        ...(citation
          ? {
              reviewContext: {
                target: {
                  state: 'available' as const,
                  subject: { id: continued.key.id, kind: continued.summary.type, label: continued.summary.label },
                },
                citation: {
                  state: 'available' as const,
                  question: {
                    id: citation.questionId,
                    revision: 1,
                    label: 'Storytelling',
                    grain: 'work' as const,
                    scale: homeRatingScale,
                  },
                  units: citation.units,
                  voteRevision: citation.revision,
                },
              },
            }
          : {}),
      },
      destination: { kind: 'thread', id: review.id, title: review.title },
    },
    {
      id: `discovery:community:${realm.realmId}`,
      source: 'discovery',
      occurredAt: null,
      key: { owner: 'community', kind: 'realm', route: 0, id: realm.realmId },
      summary: { id: realm.realmId, title: realm.title, address: realm.address, summary: realm.summary },
      destination: { kind: 'realm', id: realm.realmId, title: realm.title, address: realm.address },
    },
    work(bookShort.id),
    ...(state === 'reading-repeated'
      ? [
          {
            id: `discovery:semantic:${continued.key.id}`,
            source: 'discovery' as const,
            key: continued.key,
            destination: continued.destination,
            occurredAt: null,
            summary: {
              ...continued.summary,
              about: shortIntroduction(continued.key.id),
              subjectReactions: votes(continued.key.id),
            },
          },
        ]
      : []),
  ];
  const page = {
    feedItems: discovery,
    reactionsAsOf: null,
    next: personal && state === 'reading' ? 'illustrative-signed-frontier' : null,
    asOf: reviewDate,
    sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
  } satisfies FeedPage;
  if (state === 'public-owners')
    return {
      ...page,
      feedItems: discovery.filter(
        ({ destination }) => destination.kind === 'realm' || destination.kind === 'collection',
      ),
    };
  if (state === 'postcards') {
    const id = bookPublisher.id;
    const kind = 'schema:Organization';
    const publisher: FeedItem = {
      id: `discovery:semantic:${id}`,
      source: 'discovery',
      occurredAt: null,
      key: { owner: 'semantic', id, kind, route: Number.parseInt(id.slice(24, 28), 16) },
      destination: { kind: 'subject', id, title: null },
      summary: {
        id,
        type: kind,
        types: [kind],
        label: null,
        cover: null,
        creativeWork: false,
        about: shortIntroduction(id),
        subjectReactions: votes(id),
      },
    };
    return {
      ...page,
      sources: { ...page.sources, following: personal ? 'ready' : 'not_requested' },
      feedItems: [
        featured,
        ...(personal ? [illustratedPost(locale)] : []),
        publisher,
        work(ferryman.id),
        ...discovery.slice(1),
      ],
    };
  }
  if (!personal) return page;
  const discussion = interfaceDiscussionFeed();
  const followed = active ? readerFollows() : new Set([shelf.key.id]);
  const entry = entries.libraryEntries.find((item) => item.subjectId === sessions.progressSessions[0]!.subjectId)!;
  return {
    ...page,
    feedItems: [
      { ...continued, summary: { ...continued.summary, subjectReactions: votes(continued.summary.id) } },
      discussion.item,
      ...discovery,
    ],
    sources: { discovery: 'ready', following: 'ready', continue: 'ready' },
    reactionsAsOf: discussion.reactionsAsOf,
    // The illustrative rating and saved state belong only to their original occurrences.
    viewerPersonalActions:
      state === 'reading-unavailable'
        ? { state: 'unavailable', reason: 'currentness', retryable: true }
        : {
            state: 'current',
            question: { id: QUESTION, revision: 1, grain: 'work', scale: homeRatingScale, meaning: 'Overall' },
            rows: [
              {
                rowKey: continued.id,
                subjectId: continued.key.id,
                entry: {
                  state: 'present',
                  incarnationId: null,
                  audience: 'private' as const,
                  entryState: entry.state,
                  revision: entry.revision,
                },
                vote: {
                  state: 'present',
                  questionId: QUESTION,
                  questionRevision: 1,
                  audience: 'private' as const,
                  units: 16,
                  revision: 2,
                },
                actions: {
                  state: 'current',
                  allowed: [{ action: 'library_entry:update', operations: ['library_entry.put'] }],
                },
              },
              {
                rowKey: featured.id,
                subjectId: featured.key.id,
                entry: featuredEntry
                  ? {
                      state: 'present',
                      incarnationId: null,
                      audience: featuredEntry.audience ?? 'private',
                      entryState: featuredEntry.state,
                      revision: featuredEntry.revision,
                    }
                  : { state: 'absent' },
                vote: { state: 'absent', questionId: QUESTION, questionRevision: 1 },
                actions: {
                  state: 'current',
                  allowed: [{ action: 'library_entry:update', operations: ['library_entry.put'] }],
                },
              },
            ],
          },
    viewerFollows: {
      state: 'current',
      rows: [
        {
          targetType: 'collection',
          targetId: shelf.key.id,
          following: followed.has(shelf.key.id),
          actions: { follow: true, unfollow: true },
        },
        {
          targetType: 'realm',
          targetId: realm.realmId,
          following: followed.has(realm.realmId),
          actions: { follow: true, unfollow: true },
        },
      ],
    },
  };
}

/** Illustrative feed envelopes from recorded native owner summaries, NOT native feed acceptance recordings. */
export function homeFeedStoryPage(
  locale = 'en',
  personal = true,
  state: HomeFeedStory = selected,
  cursor?: string,
  kind?: string,
  realmId?: string,
  ratingQuestionId?: string,
): FeedPage {
  if (state === 'realm-discussion' || state === 'conversation-counts' || state === 'conversation-withheld') {
    const { item, reactionsAsOf } = interfaceDiscussionFeed(
      undefined,
      state === 'realm-discussion' ? undefined : state,
    );
    const more =
      state === 'realm-discussion'
        ? []
        : newestRealmDiscussions.slice(1, 3).map((row) => interfaceDiscussionFeed(row).item);
    return {
      feedItems: personal ? [item, ...more] : [],
      reactionsAsOf,
      next: null,
      asOf: '2026-11-01T18:00:00.000Z',
      sources: { discovery: 'ready', following: personal ? 'ready' : 'not_requested', continue: 'not_requested' },
    };
  }
  const first = home.reads.r0.body.subjects[0]!;
  const labels = first.labels as Record<string, string>;
  const label = { value: labels[locale] ?? labels.en!, language: labels[locale] ? locale : 'en' };
  const { subject: sessionSubject, ...session } = sessions.progressSessions[0]!;
  const cards = state === 'cards' || state === 'long-cards';
  const reading = readingFixture(state) || state === 'public-owners';
  const prince = reading && state !== 'reading-saved' ? littlePrinceSummary([locale]) : undefined;
  const continuedSummary =
    state === 'reading-saved'
      ? classicSummary(classicBook('dream-of-the-red-chamber').id, locale)
      : prince
        ? { ...prince, cover: { ...prince.cover, credit: v.parse(credit, prince.cover.credit) } }
        : { ...sessionSubject, label };
  const subjectId = continuedSummary.id;
  const discovery: FeedItem = {
    id: `semantic:${first.id}`,
    source: 'discovery',
    key: { owner: 'semantic', kind: first.type, route: Number.parseInt(first.id.slice(24, 28), 16), id: first.id },
    occurredAt: null,
    summary: {
      id: first.id,
      type: first.type,
      types: [first.type],
      label,
      creativeWork: true,
      cover: null,
      about: shortIntroduction(first.id),
    },
    destination: { kind: 'subject', id: first.id, title: label.value },
  };
  if (state === 'reservations' && !kind && !realmId && !ratingQuestionId) {
    return {
      feedItems: ['动画剧情', '室内乐配乐', '动画配乐', '新书书评'].map((title, index): FeedItem => {
        const id = `0193ca00-0000-7000-8000-00000000021${index}`;
        const type = 'schema:Book';
        return {
          id: 'discovery:semantic:' + id,
          source: 'discovery',
          key: { owner: 'semantic', kind: type, route: Number.parseInt(id.slice(24, 28), 16), id },
          occurredAt: null,
          summary: {
            id,
            type,
            types: [type],
            label: { value: title, language: 'zh-Hans' },
            creativeWork: true,
            cover: null,
          },
          destination: { kind: 'subject', id, title },
        };
      }),
      sources: { discovery: 'ready', following: 'not_requested', continue: 'not_requested' },
      asOf: '2026-11-01T18:00:00.000Z',
      next: null,
    };
  }
  const followed: FeedItem = {
    id: `activity:${thread.thread.id}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: thread.thread.route, id: thread.thread.id },
    occurredAt: thread.thread.createdAt,
    summary: {
      id: thread.thread.id,
      kind: 'discussion',
      title: thread.thread.title,
      createdAt: thread.thread.createdAt,
    },
    destination: { kind: 'thread', id: thread.thread.id, title: thread.thread.title },
  };
  const continued: FeedItem = {
    id: `continue:${subjectId}`,
    source: 'continue',
    key: {
      owner: 'semantic',
      kind: continuedSummary.type,
      route: Number.parseInt(subjectId.slice(24, 28), 16),
      id: subjectId,
    },
    occurredAt: session.startedAt,
    summary: continuedSummary,
    destination: { kind: 'subject', id: subjectId, title: continuedSummary.label.value },
    continue: {
      subjectId,
      state: null,
      lastActivityAt: session.startedAt,
      subject: continuedSummary,
      activeProgressSession: {
        ...session,
        subjectId,
        mode: 'completed_units',
        state: 'active',
        presentation: recordedProgressPresentation('completed_units', session.unit, locale),
      },
    },
  };
  if ((state === 'continuous' || state === 'arrivals') && !kind && !realmId && !ratingQuestionId) {
    const start = cursor?.startsWith('further-') ? Number(cursor.slice('further-'.length)) : 0;
    const first = readingPage(locale, personal, state, continued);
    const records = [...first.feedItems];
    for (const { id, type } of bookSubjects) {
      if (type !== 'schema:Book' || records.some((item) => item.key.id === id)) continue;
      const { cover, ...summary } = bookSummary(id, locale);
      records.push({
        id: 'discovery:semantic:' + id,
        source: 'discovery',
        occurredAt: null,
        key: { owner: 'semantic', kind: type, route: Number.parseInt(id.slice(24, 28), 16), id },
        summary: {
          ...summary,
          about: shortIntroduction(id),
          cover: cover && cover.media !== bookCover ? { ...cover, credit: v.parse(credit, cover.credit) } : null,
        },
        destination: { kind: 'subject', id, title: summary.label.value },
      });
      if (records.length === 98) break;
    }
    // Repeat one boundary occurrence, then open an actual Realm conversation beyond the first response.
    if (personal) {
      records.splice(26, 0, ...newestRealmDiscussions.slice(1, 4).map((row) => interfaceDiscussionFeed(row).item));
      records.splice(84, 0, ...newestRealmDiscussions.slice(4).map((row) => interfaceDiscussionFeed(row).item));
    }
    const arrivals = state === 'arrivals' && personal && start === 0;
    const latest = cursor === 'arrivals-new' || (!cursor && Date.now() >= arrivalAt);
    if (arrivals && latest) records.unshift(interfaceDiscussionFeed(newestRealmDiscussions[1]!).item);
    const feedItems = records.slice(start, start + 20);
    const next = start + 20 < records.length ? 'further-' + (start + (start === 0 ? 19 : 20)) : null;
    return start === 0
      ? { ...first, feedItems, next, ...(arrivals && { replay: latest ? 'arrivals-new' : 'arrivals-original' }) }
      : { feedItems, next, sources: first.sources, asOf: first.asOf, reactionsAsOf: first.reactionsAsOf ?? null };
  }
  if (state === 'reading-group' && !cursor && kind === 'collection' && !ratingQuestionId && !realmId) {
    const page = readingPage(locale, personal, state, continued);
    const follows = page.viewerFollows;
    return {
      feedItems: page.feedItems.filter((item) => item.destination.kind === 'collection'),
      next: null,
      asOf: page.asOf,
      sources: page.sources,
      ...(follows?.state === 'current' && {
        viewerFollows: { ...follows, rows: follows.rows.filter((row) => row.targetType === 'collection') },
      }),
    };
  }
  if (reading && !cursor && !kind && !ratingQuestionId && !realmId) {
    const page = readingPage(locale, personal, state, continued);
    if (
      state === 'review-omitted' ||
      state === 'review-selected' ||
      state === 'review-vote-lost' ||
      state === 'review-vote-interrupted'
    ) {
      // Guest discovery never includes the followed discussion or its reply.
      const items = personal ? cardReadingItems(page) : page.feedItems;
      return {
        asOf: page.asOf,
        next: null,
        reactionsAsOf: page.reactionsAsOf ?? null,
        feedItems: items
          .filter((item) => item.key.owner === 'content')
          .sort((a, b) => Number(b.key.kind === 'review') - Number(a.key.kind === 'review')),
        sources: { ...page.sources, continue: 'not_requested' },
      };
    }
    return cards && personal ? { ...page, feedItems: cardReadingItems(page, state === 'long-cards') } : page;
  }
  const curated: FeedItem = {
    id: `activity:${collection.collection.id}`,
    source: 'following',
    key: { owner: 'library', kind: 'collection', route: 4660, id: collection.collection.id },
    occurredAt: collection.collection.updatedAt,
    summary: {
      id: collection.collection.id,
      title: collection.collection.title,
      description: collection.collection.description,
      curator: { state: 'unavailable', reason: 'native_projection' },
      presentationKind: null,
      presentationKindSource: 'mixed',
      cover: null,
      coverSource: 'none',
    },
    destination: { kind: 'collection', id: collection.collection.id, title: collection.collection.title },
  };
  const reviewId = '01a17a3b-09b4-77bf-a24b-1234ebeab5b3';
  const reviewTime = '2026-10-20T10:00:00.000Z';
  const reviewed: FeedItem = {
    id: `activity:${reviewId}`,
    source: 'following',
    key: { owner: 'content', kind: 'thread', route: thread.thread.route, id: reviewId },
    occurredAt: reviewTime,
    summary: {
      id: reviewId,
      kind: 'review',
      title: 'A careful reread',
      createdAt: reviewTime,
    },
    destination: { kind: 'thread', id: reviewId, title: 'A careful reread' },
  };
  // Explicit selected wire examples; this fake is not the native candidate-selection implementation.
  const selectedItems =
    kind === first.type
      ? state === 'following' || cursor
        ? []
        : personal
          ? [discovery, continued]
          : [discovery]
      : kind === 'collection'
        ? personal
          ? [curated]
          : []
        : kind === 'thread'
          ? personal
            ? [followed, reviewed]
            : []
          : [];
  const items =
    kind !== undefined
      ? selectedItems
      : !personal
        ? [discovery]
        : state === 'following'
          ? cursor
            ? [reviewed]
            : [curated, followed]
          : cursor
            ? [curated]
            : [discovery, followed, continued];
  // Question examples contain only reviewed Subjects. They do not claim native witness proof.
  const questionItems =
    ratingQuestionId === homeQuestionStoryPage().ratingQuestions[0]!.id &&
    (kind === undefined || kind === first.type) &&
    state !== 'following' &&
    !cursor
      ? personal
        ? [discovery, continued]
        : [discovery]
      : [];
  return {
    feedItems:
      state === 'empty' || state === 'preparing' || state === 'unavailable' || (state === 'sparse' && !cursor)
        ? []
        : ratingQuestionId !== undefined
          ? questionItems
          : state === 'partial' && personal
            ? kind === undefined || kind === first.type
              ? [discovery, continued]
              : []
            : items,
    next:
      !cursor &&
      (state === 'sparse' ||
        ratingQuestionId !== undefined ||
        kind !== undefined ||
        ((state === 'mixed' || state === 'following' || realmId !== undefined) && personal))
        ? 'illustrative-signed-frontier'
        : null,
    asOf: '2026-11-01T00:00:00.000Z',
    sources: {
      discovery:
        state === 'following'
          ? 'not_requested'
          : state === 'unavailable'
            ? 'unavailable'
            : state === 'preparing'
              ? 'preparing'
              : 'ready',
      following: !personal
        ? 'not_requested'
        : state === 'partial' || state === 'unavailable'
          ? 'unavailable'
          : state === 'preparing'
            ? 'preparing'
            : 'ready',
      continue:
        !personal || state === 'following'
          ? 'not_requested'
          : state === 'unavailable'
            ? 'unavailable'
            : state === 'preparing'
              ? 'preparing'
              : 'ready',
    },
  };
}

/** Bounded Home-only illustrative metadata using the existing native-kind example identities/labels. */
export function homeKindStoryPage(cursor?: string): DiscoveryKinds {
  const { count: _bookCount, ...book } = discoveryExample.kinds.values.find((kind) => kind.id === 'schema:Book')!;
  const { count: _accountCount, ...account } = discoveryExample.kinds.values.find((kind) => kind.id === 'account')!;
  return cursor ? { values: [account], next: null } : { values: [book], next: 'illustrative-kind-frontier' };
}

/** Illustrative native-format Space point envelope; no membership or continuity certificate. */
export const homeStorySpace = {
  realmId: '01a1a000-0000-7000-8000-000000000812',
  headRevisionId: '01a1a000-0000-7000-8000-000000000813',
  state: 'active' as const,
  address: 'home-reading-room',
  title: 'Home Reading Room',
  summary: 'Meet other readers, share a passage and choose a book for next month.',
  predecessor: null,
  creator: '01a1a000-0000-7000-8000-000000000814',
  author: '01a1a000-0000-7000-8000-000000000814',
  createdAt: '2026-11-01T00:00:00.000Z',
  revisionCreatedAt: '2026-11-01T00:00:00.000Z',
};

/** Native-format illustrative metadata only, isolated to the Home route. */
export function homeQuestionStoryPage(cursor?: string): HomeQuestionPage {
  const question: HomeQuestion = {
    id: cursor ? '00000000-0000-7000-8000-000000000002' : '00000000-0000-7000-8000-000000000001',
    revision: 1,
    label: cursor ? 'Character portrayal' : 'Overall impression',
    grain: cursor ? 'character' : 'work',
    scale: { min: 0, max: 100, displayStep: 5 },
  };
  return { ratingQuestions: [question], next: cursor ? null : 'illustrative-question-frontier' };
}

const kindPageRequest = v.object({
  representation: v.literal('discovery-v1'),
  kindPage: v.object({ cursor: v.optional(v.string()), metadataOnly: v.literal(true) }),
});

function readingRoutes(): FakeRoute[] {
  const active = () => homeActive && readingFixture(selected);
  const subject = (id: string) =>
    selected !== 'votes-unavailable' &&
    (id === littlePrinceWork.id ||
      (selected === 'postcards' && (id === bookPublisher.id || id === ferryman.id)) ||
      id === featuredWork(selected) ||
      (id === bookShort.id && selected !== 'cards' && selected !== 'long-cards'));
  const watermark = () => ({ epoch: 1, position: String(revision) });
  return [
    ...(['GET', 'PUT', 'DELETE', 'PATCH'] as const).map((method): FakeRoute => ({
      method,
      path: /^\/v1\/follows\/([^/]+)$/,
      story: ({ request, match }) => {
        const id = match?.[1];
        const collectionId =
          selected === 'reading-group' ? collectionReviewIds.readingGroup : collectionReviewIds.books;
        if (!active() || !id || (id !== littlePrinceRealm.realmId && id !== collectionId)) return;
        if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
        const follows = readerFollows();
        if (method === 'PUT') follows.add(id);
        if (method === 'DELETE') follows.delete(id);
        return storyFollowPoint(follows, request, {
          targetId: id,
          targetType: id === littlePrinceRealm.realmId ? 'realm' : 'collection',
          state: follows.has(id) ? 'following' : 'unfollowed',
          reason: 'explicit',
          updatedAt: reviewDate,
        });
      },
    })),
    ...(['GET', 'PUT', 'DELETE'] as const).map((method): FakeRoute => ({
      method,
      path: /^\/v1\/(subjects|threads)\/([^/]+)\/reaction$/,
      story: async ({ request, match }) => {
        const id = match?.[2];
        if (!active() || !id || (match?.[1] === 'subjects' ? !subject(id) : id !== communityThread('review').id))
          return;
        if (!request.headers.has('authorization')) return { status: 401, code: 'unauthorized' };
        const votes = readerVotes();
        if (method === 'GET') return { status: 200, kind: votes.get(id) ?? null };
        if (selected === 'review-vote-interrupted' && !interrupted) {
          interrupted = true;
          return { status: 503, code: 'dependency_unavailable' };
        }
        if (method === 'PUT') {
          const parsed = v.safeParse(v.object({ kind: v.string() }), await request.json());
          const kind = parsed.success && parsed.output.kind;
          if (!isEnabledContentVote(kind)) return { status: 400, code: 'invalid_reaction' };
          if (!active() || votesByReader.get(storyAccountId()) !== votes) return;
          votes.set(id, kind);
        } else votes.delete(id);
        revision++;
        if (selected === 'review-vote-lost' && !interrupted) {
          interrupted = true;
          return { status: 503, code: 'dependency_unavailable' };
        }
        return { status: 204 };
      },
    })),
    {
      method: 'GET',
      path: /^\/v1\/subjects\/([^/]+)\/reactions$/,
      story: ({ request, match }) => {
        const id = match?.[1];
        if (!active() || !id || !subject(id)) return;
        const { counts } = readingVotes(id, request.headers.has('authorization'), true);
        return {
          status: 200,
          watermark: watermark(),
          counts: Object.entries(counts).map(([kind, count]) => ({ kind, count })),
        };
      },
    },
    {
      method: 'GET',
      path: /^\/v1\/threads\/([^/]+)$/,
      story: ({ request, match }) => {
        if (!active()) return;
        const thread = communityThread('review');
        if (match?.[1] !== thread.id) return;
        const { kind, counts } = readingVotes(thread.id, request.headers.has('authorization'), true);
        return {
          status: 200,
          thread: { ...thread, reactions: counts, viewerReaction: kind },
          reactionsAsOf: watermark(),
        };
      },
    },
  ];
}

export const routes: FakeRoute[] = [
  ...readingRoutes(),
  ...readingExamples,
  {
    method: 'GET',
    path: '/v1/rating-questions',
    story: ({ request }) => {
      if (!homeActive) return;
      if (selected === 'questions-unavailable') return { status: 503, code: 'dependency_unavailable' };
      const cursor = new URL(request.url).searchParams.get('cursor') ?? undefined;
      if (selected === 'questions-restart' && cursor) return { status: 409, code: 'stale_cursor' };
      if (selected === 'questions-same-input-retry' && cursor && questionCursorFailures++ === 0)
        return { status: 503, code: 'dependency_unavailable' };
      if (selected === 'questions-sparse' && !cursor)
        return { status: 200, ratingQuestions: [], next: 'illustrative-question-frontier' };
      const page = homeQuestionStoryPage(cursor);
      return { status: 200, ...page };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/rating-questions\/([^/]+)$/,
    story: ({ match }) => {
      if (!homeActive) return;
      if (selected === 'question-lost') return { status: 404, code: 'not_found' };
      const question = [homeQuestionStoryPage(), homeQuestionStoryPage('illustrative-question-frontier')]
        .flatMap((page) => page.ratingQuestions)
        .find((question) => question.id === match?.[1]);
      if (selected === 'question-retired' && question)
        return {
          status: 200,
          ...question,
          realmId: '00000000-0000-7000-8000-000000000003',
          canonicalLabel: question.label,
          labelRevision: 2,
          meaning: 'A retired Realm-scoped question',
          lifecycle: { state: 'retired', revision: 2 },
        };
      return question ? { status: 200, ...question } : { status: 404, code: 'not_found' };
    },
  },

  {
    method: 'GET',
    path: '/v1/realmAddresses/home-reading-room',
    story: () => (homeActive ? { status: 200, realmId: homeStorySpace.realmId } : undefined),
  },
  {
    method: 'GET',
    path: `/v1/realms/${homeStorySpace.realmId}`,
    story: () => {
      if (!homeActive) return;
      spaceReads++;
      if (selected === 'space-unavailable') return { status: 404, code: 'not_found' };
      const realm = {
        ...homeStorySpace,
        headRevisionId:
          selected === 'space-identity-changed' && spaceReads > 1
            ? '01a1a000-0000-7000-8000-000000000815'
            : homeStorySpace.headRevisionId,
      };
      return { status: 200, realm };
    },
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      if (!homeActive) return;
      const story = selected;
      const body = v.safeParse(kindPageRequest, await request.json());
      if (!body.success) return;
      if (story === 'kinds-unavailable') return { status: 503, code: 'dependency_unavailable' };
      const kinds = homeKindStoryPage(body.output.kindPage.cursor);
      if (story === 'reading-group')
        kinds.values.push({ id: 'collection', labels: { en: 'Collections' }, icon: 'collection' });
      return {
        status: 200,
        kinds: { ...kinds, next: story === 'kinds-next' ? kinds.next : null },
        as_of: '2026-11-01T00:00:00Z',
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/feedItems',
    story: async ({ request }) => {
      const url = new URL(request.url);
      const story = selected;
      const held = heldFeed;
      if (held) {
        held.requests.push(url);
        await held.wait;
      }
      if (story === 'first-interruption' && !url.searchParams.has('cursor')) {
        return { status: 503, code: 'dependency_unavailable' };
      }
      if (story === 'continuous' && url.searchParams.get('cursor') === 'further-39' && !interrupted) {
        interrupted = true;
        return { status: 503, code: 'overloaded' };
      }
      if (story === 'expired-page' && url.searchParams.has('cursor')) return { status: 409, code: 'invalid_cursor' };
      const locale = request.headers.get('accept-language')?.split(',')[0] ?? 'en';
      const personal = request.headers.has('authorization');
      const state = url.searchParams.get('stream') === 'following' ? 'following' : story;
      return {
        status: 200,
        ...homeFeedStoryPage(
          locale,
          personal,
          state,
          url.searchParams.get('cursor') ?? undefined,
          url.searchParams.get('kind') ?? undefined,
          url.searchParams.get('realmId') ?? undefined,
          url.searchParams.get('ratingQuestionId') ?? undefined,
        ),
      };
    },
  },
];
