import { reviewerAvatar } from '../fixtures/profile-artwork';
import {
  rankReviewThemes,
  reviewTagIds,
  bookReviewStarBand,
  normalizeReviewTitle,
  parseSubjectReviewQuery,
  standardBookReviewRating,
  type SubjectReviewQuery,
  type SubjectThreadSort,
} from '@rezics/composition';
import { documentTextOutsideSpoilers } from '@rezics/document';
import type { RevisePostInput, StartThreadInput, VoteCitation } from '../../threads/post-writes';
import type { FakeRoute } from '../fake-modules';
import { communityAuthor, communityCurrentEntry, communityThreadPage, communityThread } from './subject-community';
import { authoredReadingPage } from './thread-reading-page';
import { GLOBAL, reviewQuestions } from './ratings';
import { storyAccountId } from './identities';

type Example = {
  title: string;
  text: string;
  units: number | null;
  aspect?: { questionId: string; units: number; revision: number };
  spoiler?: true;
  authorTags?: readonly Concept[];
  platformTags?: readonly Concept[];
};
type Thread = ReturnType<typeof communityThread>;

export function bookFixtureReviewQuery(kind: string, search: URLSearchParams) {
  return kind === 'review'
    ? parseSubjectReviewQuery({
        q: search.get('q') ?? undefined,
        reviewTagId: search.get('reviewTagId') ?? undefined,
        ratingQuestionId: search.get('ratingQuestionId') ?? undefined,
        stars: search.get('stars') ?? undefined,
      })
    : undefined;
}

export function bookFixtureSort(query: URLSearchParams): SubjectThreadSort | undefined {
  const sort = query.get('sort');
  return sort === 'newest' || sort === 'oldest' ? sort : undefined;
}

// Assigned to specific opening revisions in the fixture. No public row carries raw provenance.
const assignments = new WeakMap<Thread['firstPost'], Set<string>>();
const concepts = {
  sound: ['0193b000-0000-7000-8000-000000080007', 'Sound design'],
  puzzles: ['0193b000-0000-7000-8000-000000080008', 'Environmental puzzles'],
  voice: ['0193b000-0000-7000-8000-000000080001', 'Narrative voice'],
  maps: ['0193b000-0000-7000-8000-000000080002', 'Illustrations'],
  memory: ['0193b000-0000-7000-8000-000000080003', 'Memory'],
  place: ['0193b000-0000-7000-8000-000000080004', 'Setting'],
  translation: ['0193b000-0000-7000-8000-000000080005', 'Translation'],
  aloud: ['0193b000-0000-7000-8000-000000080006', 'Reading aloud'],
} as const;
type Concept = keyof typeof concepts;
const names = new Map<string, string>(Object.values(concepts));
export function assignAtlasThemes(thread: Thread, example: Example) {
  const id = (key: Concept) => concepts[key][0];
  assignments.set(
    thread.firstPost,
    reviewTagIds(example.authorTags?.map(id) ?? [], example.platformTags?.map(id) ?? []),
  );
}

export const reviewConcepts = Object.values(concepts).map(([id, name]) => ({ id, name }));
const illustrations: Record<string, string> = {
  en: concepts.maps[1],
  'zh-Hant': '插圖',
  'zh-Hans': '插图',
  ja: '挿絵',
};

function themeName(id: string, locale: string) {
  return (id === concepts.maps[0] && illustrations[locale]) || names.get(id);
}

type ReviewSubmission = Pick<
  Extract<StartThreadInput, { kind: 'review' }>,
  'title' | 'body' | 'reviewTagIds' | 'voteCitations' | 'voteCitation'
>;

/** One signed-in Global review per work and story visit. Later vote edits leave the cited revision intact. */
export function workReviewVisit(
  subject: { id: string; label: string },
  threadId: string,
  postId: (revision: number) => string,
  voteFor: (questionId: string) => Pick<VoteCitation, 'units' | 'revision'> | undefined,
) {
  let thread: Thread | undefined;
  let revision = 0;

  function publish({ title, body, reviewTagIds: themes, voteCitations, voteCitation }: ReviewSubmission) {
    if (thread) return { status: 409, existingThreadId: thread.id };
    const citations = voteCitations ?? (voteCitation ? [voteCitation] : []);
    for (const citation of citations) {
      const vote = voteFor(citation.questionId);
      if (!vote || vote.units !== citation.units || vote.revision !== citation.revision)
        return { status: 409, code: 'conflict' };
    }
    const base = communityThread('review', false, subject);
    const authorId = storyAccountId();
    const createdAt = new Date().toISOString();
    const licence = 'LicenseRef-rezics-terms';
    thread = {
      ...base,
      id: threadId,
      title,
      authorId,
      createdAt,
      licence,
      reactions: {},
      viewerReaction: null,
      firstPost: {
        ...base.firstPost,
        id: postId(0),
        revisionId: postId(++revision),
        threadId,
        authorId,
        createdAt,
        licence,
        body,
        voteCitation: citations[0] ?? null,
        voteCitations: citations,
      },
    };
    assignments.set(thread.firstPost, reviewTagIds(themes ?? [], []));
    return { status: 201, thread };
  }

  return {
    get thread() {
      return thread;
    },
    themes(locale: string) {
      const tags = thread && assignments.get(thread.firstPost);
      const author = Array.from(tags ?? []).flatMap((id) => {
        const name = themeName(id, locale);
        return name ? [{ id, name }] : [];
      });
      return { author, automatic: [] };
    },
    suggest(request: Request) {
      const query = new URL(request.url).searchParams;
      if (query.get('filter') !== JSON.stringify({ type: { in: ['skos:Concept'] } })) return;
      const text = query.get('q')?.trim().toLowerCase();
      const subjects = reviewConcepts.flatMap(({ id, name }) => {
        const labels = id === concepts.maps[0] ? illustrations : { en: name };
        return text && Object.values(labels).some((label) => label.toLowerCase().includes(text))
          ? [{ id, type: 'skos:Concept', labels, summary: null }]
          : [];
      });
      return { status: 200, subjects, as_of: '2026-11-10T12:00:00.000Z' };
    },
    publish,
    async create(request: Request) {
      if (!request.headers.has('authorization')) return;
      const input = (await request.json()) as StartThreadInput;
      if (input.kind !== 'review' || input.subjectId !== subject.id || input.placeId !== GLOBAL) return;
      return publish(input);
    },
    async revise(request: Request) {
      if (!thread || !request.headers.has('authorization') || thread.authorId !== storyAccountId()) return;
      const input = (await request.json()) as RevisePostInput;
      const previous = thread.firstPost;
      if (request.headers.get('if-match') !== JSON.stringify(previous.revisionId)) return { status: 412 };
      const post = {
        ...previous,
        body: input.body,
        revisionId: postId(++revision),
        revisedAt: new Date().toISOString(),
        ...(input.voteCitations
          ? { voteCitation: input.voteCitations[0] ?? null, voteCitations: input.voteCitations }
          : {}),
      };
      thread = { ...thread, title: input.title ?? thread.title, firstPost: post };
      assignments.set(post, input.reviewTagIds ? reviewTagIds(input.reviewTagIds, []) : assignments.get(previous)!);
      return { status: 200, post };
    },
  };
}

export function assignHarbourThemes(thread: Thread, example: number) {
  const tags: Partial<Record<number, Concept[]>> = {
    0: ['place'],
    1: ['sound'],
    4: ['translation'],
    6: ['place'],
    7: ['puzzles'],
    11: ['puzzles', 'aloud'],
  };
  assignments.set(
    thread.firstPost,
    reviewTagIds(
      (tags[example] ?? []).map((key) => concepts[key][0]),
      [],
    ),
  );
}

export function bookReviewThemes(
  rows: Thread[],
  query: SubjectReviewQuery | undefined,
  includeTotal: boolean,
  locale = 'en',
) {
  if (query?.reviewTagId) {
    const name = themeName(query.reviewTagId, locale);
    return name ? { selectedReviewTagName: name } : {};
  }
  if (!includeTotal) return {};
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const id of assignments.get(row.firstPost) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts.size ? { reviewTags: rankReviewThemes(counts, (id) => themeName(id, locale)) } : {};
}

export function matchingBookReviews<T extends Thread>(
  rows: T[],
  query?: SubjectReviewQuery,
  sort?: SubjectThreadSort,
): T[] {
  // Showcase openings are published at creation. The supplied population is already in activity order.
  if (sort)
    rows = rows.toSorted(
      (a, b) => (sort === 'oldest' ? 1 : -1) * (a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    );
  if (!query) return rows;
  const text = query.q;
  return rows.filter(({ title, firstPost, card }) => {
    if (query.reviewTagId && !assignments.get(firstPost)?.has(query.reviewTagId)) return false;
    const citations = firstPost.voteCitations ?? (firstPost.voteCitation ? [firstPost.voteCitation] : []);
    if (query.ratingQuestionId && !citations.some((c) => c.questionId === query.ratingQuestionId)) return false;
    if (query.stars !== undefined) {
      const rating = citations.map(standardBookReviewRating).find((value) => value !== undefined);
      if (rating === undefined || bookReviewStarBand(rating) !== query.stars) return false;
    }
    if (text === undefined || normalizeReviewTitle(title ?? '').includes(text)) return true;
    // The fixture can conceal the entire opening without marking individual document spans.
    if (card?.state === 'current' && card.presentation.state === 'current' && card.presentation.spoiler) return false;
    return (
      !!firstPost.body &&
      documentTextOutsideSpoilers(firstPost.body).some((run) => normalizeReviewTitle(run).includes(text))
    );
  });
}

export function showcaseThreadPage({
  subject,
  kind,
  place,
  member,
  limit,
  cursor,
  prefix,
  population,
  reviewQuery,
  sort,
  includeTotal = true,
}: {
  subject: { id: string; label: string };
  kind: 'review' | 'discussion';
  place: string;
  member: boolean;
  limit: number;
  cursor: string | undefined;
  prefix: string;
  population: { length: number; at(index: number): Thread | undefined };
  sort?: SubjectThreadSort | undefined;
  reviewQuery?: SubjectReviewQuery | undefined;
  includeTotal?: boolean;
}) {
  const total = place === GLOBAL ? population.length : 0;
  const row = (index: number) => population.at(index)!;
  const matches =
    sort || reviewQuery || (kind === 'review' && includeTotal && !cursor && total <= 200)
      ? matchingBookReviews(
          Array.from({ length: total }, (_, index) => row(index)),
          reviewQuery,
          sort,
        )
      : undefined;
  const count = matches?.length ?? total;
  if (sort) prefix += `:${sort}`;
  const scope = reviewQuery ? `${prefix}:${encodeURIComponent(JSON.stringify(reviewQuery))}` : prefix;
  const start = cursor?.startsWith(scope + ':') ? Number(cursor.slice(scope.length + 1)) : 0;
  const offset = Number.isSafeInteger(start) && start >= 0 ? start : 0;
  const size = Math.min(limit, Math.max(0, count - offset));
  const rows = matches?.slice(offset, offset + size) ?? Array.from({ length: size }, (_, index) => row(offset + index));
  const next = offset + size < count ? `${scope}:${offset + size}` : null;
  const review = kind === 'review' && place === GLOBAL;
  const entry = review ? communityCurrentEntry(kind, subject, place, member ? 'allowed' : 'sign-in') : undefined;
  return {
    ...communityThreadPage(kind, subject, rows, next, place, entry),
    ...(review && matches ? bookReviewThemes(matches, reviewQuery, includeTotal && !cursor && total <= 200) : {}),
    ...(sort ? { sort } : {}),
    ...(reviewQuery ? { reviewQuery } : {}),
    ...(includeTotal && review && !cursor ? { reviewTotal: { state: 'exact' as const, value: count } } : {}),
  };
}

export const atlasReviewExamples: readonly Example[] = [
  {
    authorTags: ['place', 'maps'],
    platformTags: ['maps', 'memory'],
    title: 'A city worth getting lost in',
    text: 'The quiet precision of the harbour scenes stayed with me long after the mystery resolved. Sora’s choices make the city feel lived in, and the illustrations reward returning to earlier chapters. The earliest drawing puts the fish market almost at the centre. As the story goes on, the same wedge of street appears at the side of other maps, half a block here and a narrow corner there. It took me a surprisingly long time to notice that I had been carrying the first map in my head.\n\nI particularly liked the scenes in which someone brings a lost object to the wrong doorstep. The people who answer usually know whose it is before Sora does, but they don’t all agree about what returning it would mean. A borrowed day might be a gift to one person and a difficult memory to another. The book allows them both the time to decide.\n\nThe middle lagged for me when several new narrators arrived one after the other. I read a few interludes separately on the second pass and caught more of what they were doing. On its own, the account of a window left open during a storm is a small domestic story. In sequence, you can see why the next narrator thinks the storm happened on a different day. That was worth slowing down for.\n\nI came back the evening after I finished to look at the last map again. There is a little route I had drawn in my head that is never on the page. I think that is what I liked most about the book: it makes room for what its readers remember incorrectly.',
    units: 14,
    aspect: { questionId: reviewQuestions[1].id, units: 8, revision: 1 },
  },
  {
    authorTags: ['maps'],
    title: 'The maps tell a second story',
    text: 'I kept a finger in the map pages throughout. The visual clues are subtle, never substitutes for the prose. At first I was looking for evidence that would tell me exactly where a character had gone. After a few chapters I began to ask what the illustrator had chosen to leave outside the frame instead. The same lane can look like part of a neighbourhood or like a road into town depending on how much of the shore we see.\n\nThe spaces without a drawing mattered too. Without a map of the post office, I had to listen to the woman at the counter explaining how she knew which delivery had gone astray. When the building finally appears again in the later foldout, I recognised it by the order of the doors. It is a lovely way of making the reader earn the view.\n\nI would have appreciated a slightly larger foldout in my edition. I read with a lamp beside me and still had to lean in a few times. That is a small complaint about a book whose images I expect to come back to.',
    units: 15,
    aspect: { questionId: reviewQuestions[2].id, units: 9, revision: 1 },
  },
  {
    authorTags: ['translation', 'voice'],
    title: 'On reading the translation beside the original',
    text: 'Mara Chen keeps the deliberate repetitions without flattening the different voices. The afterword is especially useful after reading the last interlude. I read the English first and used the original to revisit three of the shorter pieces. The station keeper repeats a greeting that other narrators use as a farewell. I had read past that detail in both languages until I heard how the greeting sounded in the middle of a longer exchange.\n\nSome of the names arrive with a different rhythm in the English. They still sound as though a person could call them across a crowded landing, which I appreciated. The trickier choices were the small expressions everybody in the harbour seems to know. The translator gives them enough room to become familiar before they get used in an argument. I found that more helpful than being told what they meant at their first appearance.',
    units: 16,
    aspect: { questionId: reviewQuestions[3].id, units: 10, revision: 1 },
  },
  {
    authorTags: ['voice'],
    title: 'Patient, luminous, and occasionally difficult',
    text: 'I almost stopped in the first market chapter. Then I read the next interlude on its own, without trying to find where it belonged on the map. That was the first time the book’s rhythm made sense to me. We get just enough of a person’s morning to see what they were hoping to do before the tide brought them something else.\n\nThe slow opening felt earned by the time the map returned with another person’s handwriting. I would still have swapped the order of two of the early interludes. Reading them close together made the people who speak briefly sound more alike than they are. Later, when the same people have a reason to disagree, the voices become much easier to distinguish.\n\nI recommended it to a friend with the advice to stop occasionally between chapters. We ended up talking about a chapter in which almost nothing happens except that a lantern is returned to the wrong shelf.',
    units: 13,
    aspect: { questionId: reviewQuestions[1].id, units: 11, revision: 1 },
  },
  { title: 'An atlas of ordinary kindness', text: 'The borrowed kettle was my favourite small detail.', units: 18 },
  {
    platformTags: ['memory', 'place'],
    title: 'A reread after ten years',
    text: 'On my first reading I wanted the mystery solved. This time the scenes at the ferry landing mattered more. The old man knows everyone by their parcels, and that turns out to be a more useful kind of remembering. He has no explanation for the atlas and no interest in what the council says it is worth. He can tell whose cloth went around a parcel just by laying it flat on the bench.\n\nI wanted the book to spend a little more time with him. Then I realised he is often there when other people have a reason to talk. On rereading, his brief replies did as much to set the pace as any of the long monologues. The ordinary timetable was still running while the numbered days were being counted and exchanged.\n\nThis time I finished slowly over a weekend. It was good to be surprised by a book I thought I remembered almost whole.',
    units: 17,
    aspect: { questionId: reviewQuestions[1].id, units: 13, revision: 1 },
  },
  {
    authorTags: ['voice', 'memory'],
    title: 'The interludes finally clicked for me',
    text: 'It helped to give the interludes their own evenings. The different narrators remember the same stairway with different numbers of steps. I tried writing them down to see if they were correcting one another. After the third walk it was clearer that each person was counting from a different door. It is the sort of partial knowledge the novel uses often, even when people are trying their best to be precise.\n\nThe repeated walks ended up as my favourite part of the book. I would read another volume about the minor characters without needing the atlas itself to make another appearance. The girl who carries water to the print shop has a whole day beyond the one we see, for instance. She is briefly annoyed about a missing bowl, and that was enough to make me wonder where she lived.\n\nSome of the chapters in the middle were easier to follow when I didn’t try to slot every recollection into a single timeline. Each voice had its own reason for starting where it did.',
    units: 16,
  },
  {
    authorTags: ['maps'],
    title: 'The revised edition gives the ending room',
    text: 'The extra space around the last map helped me follow the return journey. The folded letter was my favourite part of the ending, especially when the person who expected to receive it stops and delivers it instead. I had assumed the atlas would hold the route for her. She remembers the steps from a walk someone else described without knowing she was listening.',
    units: null,
    spoiler: true,
  },
  {
    title: 'Every borrowed day has a cost',
    text: 'The book gets unexpectedly sharp when someone tries to use a borrowed day to avoid a promise. Sora has to decide what she can return and what she will have to live with. That tension was missing from the earlier adventures, where the next discovery could usually repair the last mistake. I hadn’t expected this gentle story to let the characters be unfair to one another for quite so long.\n\nI was less persuaded by the explanation at the council meeting, which spends several pages resolving a question I had stopped asking. The promise itself was more interesting than the mechanics of the borrowed time. Whenever the book returned to the people who had to decide what to remember, I wanted to keep reading.\n\nI still like the earliest map best. It is the one place where it is easy to imagine the harbour staying as it was.',
    units: 12,
  },
  {
    authorTags: ['place'],
    title: 'I wanted more of the station keeper',
    text: 'The only character who checks the timetable twice deserves another chapter. I realised late that the station keeper notices arrivals by what the travellers ask about. If someone asks where the harbour is, they get a different answer from someone who asks whether the ferry is still running. Those brief directions quietly tell us which people have been here before.\n\nThe passage about taking a late message to a neighbour was one of the most effective scenes. Once the keeper decides to leave the station, the things normally held in place by the timetable start happening somewhere else. I wanted to see what that meant the following morning, when everyone would be waiting again.\n\nI liked the illustrations and the mystery, but the people working through their ordinary day gave me most of my reasons to stay.',
    units: 11,
    aspect: { questionId: reviewQuestions[4].id, units: 4, revision: 1 },
  },
  {
    authorTags: ['voice', 'aloud'],
    platformTags: ['voice'],
    title: 'A good book for reading aloud',
    text: 'We read one interlude each night. The changes of voice were much easier to hear than to spot on the page, especially when two narrators described the same house.',
    units: 19,
    aspect: { questionId: reviewQuestions[1].id, units: 18, revision: 1 },
  },
  {
    platformTags: ['maps'],
    title: 'The map is useful after the last page',
    text: 'I saved the foldout until I finished. Following the canal backwards revealed a path I had missed.',
    units: 14,
    aspect: { questionId: reviewQuestions[2].id, units: 19, revision: 1 },
  },
  {
    title: 'A gentle book with firm edges',
    text: 'Some of the promises made me uneasy. I kept reading.',
    units: 18,
    aspect: { questionId: reviewQuestions[1].id, units: 20, revision: 1 },
  },
];

const atlasScenes = [
  ['the folded map', 'The folds hide the little footbridge until the reader is looking for it.'],
  ['the fish market', 'The fishmongers know who has borrowed a day before the ledger shows it.'],
  ['the north stair', 'The changing stair count makes the houses stand out on a second reading.'],
  ['the print shop', 'The typesetter keeps an uneven line because the missing letter has a name.'],
  ['the island boat', 'The boatman is the first person to admit he cannot remember the crossing.'],
  ['the council window', 'Watching the meeting from the yard makes its verdict feel oddly distant.'],
  ['the message basket', 'The bundle of undelivered messages is more revealing than the ones Sora opens.'],
  ['the keeper’s watch', 'The worn watch face explains why the keeper insists on reading the timetable aloud.'],
  ['the door without a number', 'The neighbours each give a different reason for leaving the door unmarked.'],
  ['the night ferry', 'The lights from the town are still visible when the ferry seems to be going the wrong way.'],
  ['the festival lanterns', 'The lanterns make it easier to follow which procession has already crossed the square.'],
  ['the salt-stained receipt', 'The receipt records an ordinary purchase on a day everyone remembers differently.'],
] as const;

const atlasReadingNotes = [
  'A detail worth returning to',
  'After the second reading',
  'The hardest scene to picture',
  'My favourite interlude',
  'Better aloud',
  { label: 'Something the illustrations caught', authorTags: ['maps'] },
  'The translator’s choice of words',
  'A scene that took its time',
  'What I missed on the first pass',
  'The part I would read first again',
  'A chapter we disagreed about',
  'The part that felt like home',
  'More fitting on a rainy afternoon',
  'What stayed with me at the end',
] as const;

export const atlasReviewPopulation: readonly Example[] = [
  ...atlasReviewExamples,
  ...atlasReadingNotes.flatMap((note, perspective) =>
    atlasScenes.map(([scene, text], index) => ({
      ...(typeof note === 'string' ? {} : { authorTags: note.authorTags }),
      title: `${typeof note === 'string' ? note : note.label} – ${scene}`,
      text: `${text} I marked this page because it altered how I remembered the chapters on either side of it.`,
      units: 4 + ((perspective + index * 3) % 17),
    })),
  ),
];

export const chamberReviewExamples: readonly Example[] = [
  {
    title: 'The conversations between the poems',
    text: 'I remembered the poems from a previous reading. This time the interruptions and small errands around them gave the gathering its shape. The talk rarely stops just because someone has finished reading. A joke, a disagreement about a word, or a request for something from another room can send the gathering on another course.\n\nI started paying attention to who drew everyone back to the poem. Sometimes that person had said very little before. It made me want to go back to the first gathering and read it with that question in mind. I finished the book with a much clearer sense of the people who kept the evenings going.',
    units: 17,
  },
  {
    title: 'Listening for the household rules',
    text: 'I started by making a chart of who lived in which room. It helped less than I expected. What finally made things clear was noticing who could leave a conversation without explanation.\n\nThat happens so often in the early chapters that the late departures feel different, even before anyone says why.',
    units: 18,
  },
  {
    title: 'A slower second reading helped',
    text: 'Reading just one chapter at a time let me remember the names.',
    units: 13,
  },
  {
    title: 'The rooms felt familiar by the end',
    text: 'The courtyards and rooms aren’t interchangeable. Who enters a room first, and who is offered a place to sit, changes the feel of a whole exchange. I usually skip the descriptions of interiors in long novels. Here I began to look for the route people took between visits, especially on days when something awkward had happened.\n\nIf someone enters by a different route, the conversation has often already begun without them. I liked how a familiar room could seem welcoming in one chapter and uncomfortable in the next, even with the same people sitting in it.',
    units: 16,
  },
  {
    title: 'Some scenes needed a second pass',
    text: 'I found the early gatherings difficult to follow. Returning to them after I knew the household better was rewarding, though I still think the opening asks a lot of a new reader. I kept a list of names for a while, then found that memories of the entrances and departures were more useful.\n\nThe middle sections gave me time to settle in. Looking back, the people I had dismissed as background tended to be the ones carrying news across the household. I still needed the list for some early scenes, but I stopped turning to it in the middle of a conversation.',
    units: 11,
  },
  {
    title: 'A novel best read with a friend',
    text: 'My friend followed the gifts and I followed the poems. Our notes turned out to describe very different books.',
    units: null,
  },
  {
    title: 'Ordinary kindness alongside the ceremonies',
    text: 'The formal visits give the story its calendar. The quieter acts of care give me a reason to keep coming back to the people who live by it. An invitation can occupy a whole afternoon, but fetching something for a friend scarcely gets mentioned. I started marking both kinds of moment and was surprised at how often a later exchange depended on a small favour.\n\nI also appreciated that care can be inconvenient. The person offering it may be tired or distracted, and the person receiving it may wish it came from someone else. That changed how I read some exchanges I had initially found cold.',
    units: 19,
  },
  {
    title: 'I kept a notebook for the voices',
    text: 'I started writing down who was speaking when I lost track of the names. Soon I was writing down what people chose to leave unsaid instead.\n\nThe notebook was most useful when I discovered that two remarks I had assumed were private had been overheard. Small moments like that change the way I read the later disagreements.',
    units: 15,
  },
  {
    title: 'Poems worth reading twice',
    text: 'Reading them again after the surrounding conversation gave me a different sense of their audience. I used to skip ahead to see how everyone reacted, then return to the poem. This time I read the whole scene as a conversation, including the pauses while someone thought about a line.\n\nThe second reading helped because I knew who had something at stake in the gathering. I could hear one line landing differently for two listeners in the same room. I wish I had tried this earlier in the book, when the first few poems felt like interruptions to the story.',
    units: 14,
  },
  {
    title: 'The endings of visits stayed with me',
    text: 'The arrivals get more attention, but how a visitor takes leave says almost as much about their place in the household.',
    units: 20,
  },
  {
    title: 'A difficult opening with a generous payoff',
    text: 'I had to restart after the first gathering. By the end I could tell who was in a room from the way the others addressed them.',
    units: 16,
  },
  {
    title: 'Returning to the smaller rooms',
    text: 'On rereading, my favourite scenes were the two-person conversations between the large gatherings.',
    units: 18,
  },
];

const people = [
  communityAuthor,
  { id: '0193b700-0000-7000-8000-000000000001', handle: 'gwen-field', displayName: 'Gwen Field' },
  { id: '0193b700-0000-7000-8000-000000000002', handle: 'ren-vale', displayName: 'Ren Vale' },
  { id: '0193b700-0000-7000-8000-000000000003', handle: 'sami-shore', displayName: 'Sami Shore' },
  { id: '0193b700-0000-7000-8000-000000000004', handle: 'leonie-reed', displayName: 'Léonie Reed' },
];

export const atlasShowcaseReviewer = people[1]!;
export const harbourShowcaseReviewer = people[2]!;
export const atlasReviewEditor = { ...people[4]!, avatar: null };

export function bookReviewReaderAuthor(id: string) {
  const person = people.find((entry) => entry.id === id);
  return person
    ? [
        {
          id,
          handle: person.handle,
          displayName: person.displayName,
          avatar: person === atlasShowcaseReviewer ? reviewerAvatar : null,
        },
      ]
    : [];
}

// A revision returns to its opening post by location, even on a single-page thread.
export const workThreadReadPath = /^\/v1\/threads\/([^/]+)(\/reading-page|\/posts|\/posts\/([^/]+)\/location)?$/;

export function openingPostLocation(thread: Thread, postId: string) {
  return postId === thread.firstPost.id ? { status: 200, cursor: null } : { status: 404, code: 'not_found' };
}

export function workThreadReadingPage(
  thread: Thread,
  work: { id: string; type: string; label: { value: string; language: string } },
) {
  const page = authoredReadingPage(thread, [], bookReviewReaderAuthor(thread.authorId));
  if (thread.kind === 'review') {
    const { id: postId, revisionId, voteCitation } = thread.firstPost;
    const citations = (thread.firstPost.voteCitations ?? (voteCitation ? [voteCitation] : [])).map((value) => {
      const question = reviewQuestions.find((q) => q.id === value.questionId);
      return {
        state: 'available' as const,
        questionId: value.questionId,
        units: value.units,
        voteRevision: value.revision,
        metadata: { state: 'unavailable' as const },
        ...(question
          ? {
              currentQuestion: {
                id: question.id,
                label: question.label,
                revision: question.revision,
                scale: question.scale,
              },
            }
          : {}),
      };
    });
    page.reviewContext = {
      source: { threadId: thread.id, postId, revisionId },
      target: { state: 'available', subject: { id: work.id, kind: work.type, label: work.label } },
      citations: {
        state: 'current',
        items: [
          {
            postId,
            sourceRevisionId: revisionId,
            citation: citations[0] ?? { state: 'absent' },
            ...(citations.length > 1 ? { citations } : {}),
          },
        ],
      },
    };
  }
  return page;
}

export function withBookReviewAuthor(thread: Thread, index: number, own = false): Thread {
  // Repeating display names in long lists must not give the signed-in writer multiple live reviews.
  const slot = index % people.length;
  const person = thread.kind === 'review' && !own && slot === 0 ? people[1]! : people[slot]!;
  const identity = {
    handle: person.handle,
    displayName: person.displayName,
    avatar: person === atlasShowcaseReviewer ? reviewerAvatar : null,
  };
  const current = { state: 'current' as const, identity };
  return {
    ...thread,
    authorId: person.id,
    firstPost: { ...thread.firstPost, authorId: person.id },
    ...(thread.card?.state === 'current'
      ? { card: { ...thread.card, authors: { thread: current, openingPost: current } } }
      : {}),
  };
}

export function ownReviewRoute(read: (work: string) => readonly Thread[] | undefined): FakeRoute {
  return {
    method: 'GET',
    path: /^\/v1\/accounts\/([^/]+)\/threads$/,
    story: ({ request, match }) => {
      const query = new URL(request.url).searchParams;
      const work = query.get('reviewSubjectId');
      if (!work || query.get('kind') !== 'review') return;
      const rows = read(work);
      if (!rows) return;
      const author = storyAccountId();
      if (match?.[1] !== author || !request.headers.has('authorization')) return { status: 404 };
      const place = query.get('reviewPlaceId');
      const threads = rows.filter(
        (row) =>
          row.kind === 'review' &&
          row.authorId === author &&
          row.subjectIds[0] === work &&
          (!place || row.placeId === place),
      );
      return { status: 200, threads, next: null };
    },
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      const ids = new URL(request.url).searchParams.get('ids')?.split(',') ?? [];
      if (!people.slice(1).some(({ id }) => ids.includes(id))) return;
      const accounts = people
        .filter(({ id }) => ids.includes(id))
        .map((person) => ({
          ...communityAuthor,
          ...person,
          avatar: person === atlasShowcaseReviewer ? reviewerAvatar : null,
        }));
      return { status: 200, accounts, next: null };
    },
  },
];
