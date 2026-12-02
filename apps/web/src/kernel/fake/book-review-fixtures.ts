import type { FakeRoute } from '../fake-modules';
import { communityAuthor, type communityThread } from './subject-community';

type Example = { title: string; text: string; units: number | null };
type Thread = ReturnType<typeof communityThread>;

export const atlasReviewExamples: readonly Example[] = [
  {
    title: 'A city worth getting lost in',
    text: 'The quiet precision of the harbour scenes stayed with me long after the mystery resolved. Sora’s choices make the city feel lived in, and the illustrations reward returning to earlier chapters.',
    units: 14,
  },
  {
    title: 'The maps tell a second story',
    text: 'I kept a finger in the map pages throughout. The visual clues are subtle, never substitutes for the prose. A beautiful example of text and illustration sharing the storytelling.',
    units: 15,
  },
  {
    title: 'On reading the translation beside the original',
    text: 'Mara Chen keeps the deliberate repetitions without flattening the different voices. The afterword is especially useful after reading the last interlude.',
    units: 16,
  },
  {
    title: 'Patient, luminous, and occasionally difficult',
    text: 'I almost stopped in the first market chapter. Then I read the next interlude on its own, without trying to find where it belonged on the map. That was the first time the book’s rhythm made sense to me.\n\nThe slow opening felt earned by the time the map returned with another person’s handwriting.',
    units: 13,
  },
  { title: 'An atlas of ordinary kindness', text: 'The borrowed kettle was my favourite small detail.', units: 18 },
  {
    title: 'A reread after ten years',
    text: 'On my first reading I wanted the mystery solved. This time the scenes at the ferry landing mattered more. The old man knows everyone by their parcels, and that turns out to be a more useful kind of remembering.',
    units: 17,
  },
  {
    title: 'The interludes finally clicked for me',
    text: 'It helped to give the interludes their own evenings. The different narrators remember the same stairway with different numbers of steps.\n\nThe repeated walks ended up as my favourite part of the book. I would read another volume about the minor characters without needing the atlas itself to make another appearance.',
    units: 16,
  },
  {
    title: 'The revised edition gives the ending room',
    text: 'The extra space around the last map helped me follow the return journey.',
    units: null,
  },
  {
    title: 'Every borrowed day has a cost',
    text: 'The book gets unexpectedly sharp when someone tries to use a borrowed day to avoid a promise. Sora has to decide what she can return and what she will have to live with. That tension was missing from the earlier adventures, where the next discovery could usually repair the last mistake.',
    units: 12,
  },
  {
    title: 'I wanted more of the station keeper',
    text: 'The only character who checks the timetable twice deserves another chapter.',
    units: 11,
  },
  {
    title: 'A good book for reading aloud',
    text: 'We read one interlude each night. The changes of voice were much easier to hear than to spot on the page, especially when two narrators described the same house.',
    units: 19,
  },
  {
    title: 'The map is useful after the last page',
    text: 'I saved the foldout until I finished. Following the canal backwards revealed a path I had missed.',
    units: 14,
  },
  { title: 'A gentle book with firm edges', text: 'Some of the promises made me uneasy. I kept reading.', units: 18 },
];

export const chamberReviewExamples: readonly Example[] = [
  {
    title: 'The conversations between the poems',
    text: 'I remembered the poems from a previous reading. This time the interruptions and small errands around them gave the gathering its shape.',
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
    text: 'The courtyards and rooms aren’t interchangeable. Who enters a room first, and who is offered a place to sit, changes the feel of a whole exchange.',
    units: 16,
  },
  {
    title: 'Some scenes needed a second pass',
    text: 'I found the early gatherings difficult to follow. Returning to them after I knew the household better was rewarding, though I still think the opening asks a lot of a new reader.',
    units: 11,
  },
  {
    title: 'A novel best read with a friend',
    text: 'My friend followed the gifts and I followed the poems. Our notes turned out to describe very different books.',
    units: null,
  },
  {
    title: 'Ordinary kindness alongside the ceremonies',
    text: 'The formal visits give the story its calendar. The quieter acts of care give me a reason to keep coming back to the people who live by it.',
    units: 19,
  },
  {
    title: 'I kept a notebook for the voices',
    text: 'I started writing down who was speaking when I lost track of the names. Soon I was writing down what people chose to leave unsaid instead.\n\nThe notebook was most useful when I discovered that two remarks I had assumed were private had been overheard. Small moments like that change the way I read the later disagreements.',
    units: 15,
  },
  {
    title: 'Poems worth reading twice',
    text: 'Reading them again after the surrounding conversation gave me a different sense of their audience.',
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

export function bookReviewReaderAuthor(id: string) {
  const person = people.find((entry) => entry.id === id);
  return person ? [{ id, handle: person.handle, displayName: person.displayName, avatar: null }] : [];
}

export function withBookReviewAuthor(thread: Thread, index: number): Thread {
  const person = people[index % people.length]!;
  const identity = { handle: person.handle, displayName: person.displayName, avatar: null };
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

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      const ids = new URL(request.url).searchParams.get('ids')?.split(',') ?? [];
      if (!people.slice(1).some(({ id }) => ids.includes(id))) return;
      const accounts = people.filter(({ id }) => ids.includes(id)).map((person) => ({ ...communityAuthor, ...person }));
      return { status: 200, accounts, next: null };
    },
  },
];
