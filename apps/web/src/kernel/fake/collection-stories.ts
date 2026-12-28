import type { KernelRecording } from '../fake.ts';
import type { FakeRoute } from '../fake-modules.ts';
import memberPage from '../recorded/library-collection-members.json';
import subject from '../recorded/subject.json';
import agentPage from '../recorded/agent-page.json';
import fixtures from '../fixtures.json';
import { reviewCreators, reviewId, type ReviewItem } from '../fixtures/collection-showcase';
import type { CollectionMember } from '../../library/reads';

const recordedCollectionId = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba2';
const viewerId = 'story-viewer';

// Match the actual book, not IDs shared by independently recorded scenarios. No matching Genji art is served.
const memberCovers = new Map([
  ['01a17a3b-0884-721b-91ef-d7ffd7bb58e4', subject.summary.cover],
  ['01a17a3b-6b89-748f-a486-33c354ef3c9a', agentPage.reads.r2.body.links[0]!.summary.cover],
]);
const princeAuthor = subject.subject.statements['schema:author'][0]!.value.content;
const soseki = fixtures.subjects.find((item) => item.id === '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02')!;

// Illustrative FULL DTO values, not newly captured native facts. Prince uses subject.json's author/year and
// related labels; Kokoro uses fixtures.json's author record and work description (1914, not an edition date).
// Snow Country adds the author and first book publication (1937; the expanded text followed in 1948).
// Genji adds its author only: circa 1008 cannot be truthfully represented by the existing exact-year Fact.
const memberFacts: Record<string, NonNullable<CollectionMember['facts']>> = {
  '01a17a3b-6c01-77c8-94fd-810a3ae73369': {
    'schema:author': [
      { kind: 'item', id: 'illustrative:yasunari-kawabata', labels: { en: 'Yasunari Kawabata', ja: '川端康成' } },
    ],
    'schema:datePublished': [{ kind: 'time', year: 1937 }],
  },
  '01a17a3b-6bc3-764f-8727-7872d197bd93': {
    'schema:author': [
      { kind: 'item', id: 'illustrative:murasaki-shikibu', labels: { en: 'Murasaki Shikibu', ja: '紫式部' } },
    ],
  },
  '01a17a3b-0884-721b-91ef-d7ffd7bb58e4': {
    'schema:author': [
      { kind: 'item', id: princeAuthor, labels: subject.related['01a17a3b-07ab-779f-a76f-c4de973680d4'].labels },
    ],
    'schema:datePublished': [
      {
        kind: 'time',
        year: Number(subject.subject.statements['schema:datePublished'][0]!.value.content.time.slice(1, 5)),
      },
    ],
  },
  '01a17a3b-6b89-748f-a486-33c354ef3c9a': {
    'schema:author': [{ kind: 'item', id: soseki.id, labels: { en: soseki.labels.en!, ja: soseki.labels.ja! } }],
    'schema:datePublished': [{ kind: 'time', year: 1914 }],
  },
};
export const collectionStoryMembers = memberPage.members.map((member) => ({
  ...member,
  subject: { ...member.subject, cover: memberCovers.get(member.subject.id) ?? member.subject.cover },
  facts: memberFacts[member.subject.id]!,
}));

// Same title as the recorded book, with its own Subject and no borrowed cover.
export const namesakeBook: ReviewItem = {
  id: reviewId(7241),
  type: 'schema:Book',
  labels: { en: 'The Little Prince' },
  description: 'A child inherits the smallest island in a harbour where every island has a ruler.',
  year: 2014,
  creator: reviewCreators[0],
  color: '#375064',
};

// Supply these books only at their exact Subject destinations, leaving catalogue search
// and personal Library reads untouched.
export function collectionBookDestination(id: string): ReviewItem | undefined {
  if (id === namesakeBook.id) return namesakeBook;
  const book = collectionStoryMembers.find((member) => member.subjectId === id);
  if (!book || id === subject.subject.id) return;
  const art = book.subject.cover;
  const author = book.facts['schema:author']?.[0];
  const published = book.facts['schema:datePublished']?.[0];
  if (author?.kind !== 'item' || !author.labels.en) return;
  return {
    id,
    type: 'schema:Book',
    labels: { en: book.subject.label.value },
    description: author.labels.en,
    ...(published?.kind === 'time' && { year: published.year }),
    cover: art && {
      ...art,
      variants: art.variants.flatMap((variant) =>
        variant.format === 'avif' || variant.format === 'webp'
          ? [{ format: variant.format, width: variant.width }]
          : [],
      ),
    },
    color: art?.placeholder.color ?? '',
  };
}

export const collectionStoryPaths = {
  curatorPublicMany: recordedCollectionId,
  readerPublicMany: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba4',
  curatorPrivateEmpty: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba5',
  readerPrivate: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba6',
  curatorPublicOnePage: '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba7',
  curatorReadNext: '01a17a3b-6d8f-81f2-a0f8-f4ccbb7c7ba8',
} as const;

export const finalReadingId = '01a17a3b-6e78-73b5-9efd-f4cc070cc9e9';
export const readingTitle = 'Four books about distance';

export const readingDescription =
  'From a tiny planet to a crowded train, four ways to miss someone. Read the first book again after the last letter.';
export function readingSequence() {
  const [snow, genji, prince, kokoro] = structuredClone(collectionStoryMembers);
  return [
    prince!,
    { ...snow!, note: 'Watch the reflection in the train window before the snow comes into view.' },
    { ...genji!, note: 'Keep track of the poems that travel between rooms.' },
    kokoro!,
    { ...prince!, id: finalReadingId, note: 'Back to the fox. This time, linger over the colour of the wheat.' },
  ];
}

type Variant = {
  title: string;
  visibility: 'public' | 'private';
  owner: boolean;
  memberCount: number;
  memberLimit: number;
  next: string | null;
};

const variants = new Map<string, Variant>([
  [
    collectionStoryPaths.readerPublicMany,
    {
      title: readingTitle,
      visibility: 'public',
      owner: false,
      memberCount: 5,
      memberLimit: 4,
      next: 'next-page',
    },
  ],
  [
    collectionStoryPaths.curatorPrivateEmpty,
    { title: 'A private empty shelf', visibility: 'private', owner: true, memberCount: 0, memberLimit: 0, next: null },
  ],
  [
    collectionStoryPaths.curatorReadNext,
    { title: 'Read next', visibility: 'private', owner: true, memberCount: 2, memberLimit: 2, next: null },
  ],
  [
    collectionStoryPaths.readerPrivate,
    { title: 'A private shelf', visibility: 'private', owner: false, memberCount: 4, memberLimit: 4, next: null },
  ],
  [
    collectionStoryPaths.curatorPublicOnePage,
    { title: 'A one-page shelf', visibility: 'public', owner: true, memberCount: 1, memberLimit: 1, next: null },
  ],
]);

function copyRecording(recording: KernelRecording | undefined): KernelRecording | undefined {
  return recording ? structuredClone(recording) : undefined;
}

function illustratedMembers(recording: KernelRecording | undefined): KernelRecording | undefined {
  const copy = copyRecording(recording);
  const members = copy?.members;
  if (!Array.isArray(members)) return copy;
  for (const item of members) {
    if (!item || typeof item !== 'object' || !('subject' in item)) continue;
    const subject = item.subject;
    if (!subject || typeof subject !== 'object' || !('id' in subject) || !('label' in subject)) continue;
    const illustration = collectionStoryMembers.find((member) => member.subject.id === subject.id);
    // A UUID alone is not enough to associate independently recorded book metadata or art.
    if (
      !illustration ||
      !('type' in subject) ||
      subject.type !== illustration.subject.type ||
      JSON.stringify(subject.label) !== JSON.stringify(illustration.subject.label)
    )
      continue;
    if ('cover' in subject && subject.cover === null) subject.cover = structuredClone(illustration.subject.cover);
    if (!('facts' in item)) Object.assign(item, { facts: structuredClone(illustration.facts) });
  }
  return copy;
}

function variantRecording(
  id: string,
  membersPage: boolean,
  request: Request,
  recordings: Record<string, KernelRecording>,
) {
  const variant = variants.get(id);
  if (!variant) return undefined;
  const readNext = id === collectionStoryPaths.curatorReadNext;
  if ((!variant.owner || readNext) && variant.visibility === 'private' && !request.headers.has('authorization')) {
    return { status: 404, type: 'https://rezics.com/problems/not_found', title: 'Not Found', code: 'not_found' };
  }
  const base = recordings['library-collection']?.collection;
  if (!base || typeof base !== 'object') return undefined;
  if (!membersPage) {
    return {
      status: 200,
      collection: {
        ...structuredClone(base),
        id,
        curatorAccountId: variant.owner ? viewerId : 'story-curator',
        title: variant.title,
        visibility: variant.visibility,
        ...(readNext && { readNext: true, allowedVisibilityActions: [] }),
        memberCount: variant.memberCount,
        ...(variant.next && {
          description: readingDescription,
          presentationKind: 'schema:Book',
          presentationKindSource: 'owner',
          coverSource: 'member',
          cover: structuredClone(subject.summary.cover),
        }),
      },
    };
  }
  if (variant.next) {
    const continued = new URL(request.url).searchParams.get('cursor') === variant.next;
    const rows = readingSequence();
    return {
      status: 200,
      members: continued ? rows.slice(variant.memberLimit) : rows.slice(0, variant.memberLimit),
      next: continued ? null : variant.next,
    };
  }
  const source = illustratedMembers(recordings['library-collection-members']);
  const sourceMembers = Array.isArray(source?.members) ? source.members : [];
  return {
    ...source,
    status: 200,
    members: sourceMembers.slice(0, variant.memberLimit),
    next: null,
  };
}

function story({
  request,
  recordings,
  match,
}: {
  request: Request;
  recordings: Record<string, KernelRecording>;
  match: RegExpExecArray | null;
}) {
  const id = match?.[1];
  if (!id) return undefined;
  const isMembers = match?.[2] === '/members';
  if (id === recordedCollectionId && isMembers) return illustratedMembers(recordings['library-collection-members']);
  return variantRecording(id, isMembers, request, recordings);
}

export const routes: FakeRoute[] = [{ method: 'GET', path: /^\/v1\/collections\/([^/]+)(\/members)?$/, story }];
