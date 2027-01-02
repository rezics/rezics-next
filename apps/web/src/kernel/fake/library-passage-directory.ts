import { documentVersion, type DocumentSnapshot } from '@rezics/document';
import { createIllustrativeBookDocument } from '../../books/reader/illustrative-source';
import type { FakeRoute } from '../fake-modules';
import { catalogueStressId as id } from '../fixtures/book-catalogue-stress';
import { storyAccountId } from './identities';
import { chapterReaderId } from './library-checkpoint-story';

export const markedParagraph = 'Under the third step she found the brass key, still warm from somebody else’s pocket.';
const lines = [
  'When the last boat left, Mara stayed behind to count the windows. Seven were dark and the eighth was the colour of tea.',
  'A boy in a red coat had told her to wait under the clock. But the tide was already up to the station steps.',
  markedParagraph,
  'On the ring was a little paper tag. The address had almost washed away, leaving only the name of a street that had gone into the sea.',
  'She tried it on the blue door. Inside was a long, dry room full of people in wet shoes. Nobody looked up.',
  'A woman at a desk handed her a timetable. There were no numbers on it, just a row of small drawings of the moon.',
  '“Which one is mine?” Mara asked. The woman pointed to the crescent with the torn edge.',
  'Mara took the last empty chair. The gentleman beside her was sketching a lighthouse in the margin of his ticket.',
  'His watch had stopped at the hour of her departure. It began to tick as soon as he closed the cover.',
  'From the end of the platform came the high, improbable sound of a train passing through water.',
  'The windows rattled. The water on the steps withdrew by an inch, and the tea-coloured light went out.',
  'One by one the passengers rose. The boy in the red coat held the door open and waited for her.',
];
const cursor = 'passage-page-two';
const books = [
  'Low Water',
  'The Ferry',
  'Midnight',
  'The Jetty',
  'A Key to the Station',
  'A Key to the Station',
  'La clé de la gare',
];
const names = ['The clock', 'Departure', 'The night train', 'Lamp in the window', 'The key', 'The key', 'La clé'];
const excerpts = [
  'He slipped the key into his sleeve before answering.',
  'When the boat was out of sight, she returned to the clock. Its hands had not moved in all that time.',
  'The train came in with water pouring out of every open door. Only the woman with the timetable seemed to notice.',
  [
    'Seven windows were dark. In the eighth a man was trying to light a match.',
    'A child had painted a boat on each side of the box. One had a blue sail, the other a gold one.',
    'The man struck another match and held it under the wide glass mouth of a lantern.',
    'From the jetty below, Mara watched his hand come away empty. There was no wick.',
    'She climbed the iron stairs to the signal room and turned the cold handle.',
    'A draught caught the pages of an open logbook. He stopped them with a chipped cup.',
    'Across the first page someone had drawn a map of the bay as it had looked before the flood.',
    'There were narrow alleys under the ferry route and a garden in the middle of the turning basin.',
    'At the edge of the garden stood a little square that the cartographer had coloured blue.',
    'She asked what it meant. The man pointed to the brass plate by the door and waited.',
    'At first she saw only her own face. When he tilted the lamp, rows of small letters appeared.',
    'Each line was the name of a landing and the time of the last departure from it.',
    'Beside the names were pairs of painted boats, just like the ones on the box of matches.',
    'She rubbed a little salt from the corner of the plate and the last two lines came into focus.',
    'The blue sail read “北の桟橋 ⚓ 夕暮れ”. Under the gold sail she read “北の桟橋 ⚓ 夕暮れ” again.',
    'Only the second line carried a direction in ink. 🧭 À minuit, prenez le bateau pour 東港.',
  ].join(' '),
  'I made her a second key and left it under the bottom step. There was no name on the ring.',
];
const groups = books.map((book, i) => {
  const base = 980_100 + i * 10;
  const catalogueId = id(base);
  const publicationRevisionId = id(base + 1);
  const occurrenceId = id(base + 2);
  const revisionId = id(base + 3);
  const entry = { catalogueId, publicationRevisionId, rows: [{ id: id(base + 4), name: names[i]! }] };
  const language = i === 6 ? 'fr' : 'en';
  const title = i === 6 ? 'Le dernier bateau' : i === 4 ? 'The locksmith' : i === 5 ? 'The last boat' : book;
  const text =
    i === 6
      ? [
          'Après le départ du dernier bateau, Mara compta les fenêtres.',
          'La marée montait déjà sur les marches de la gare.',
          'Sous la dernière marche, elle trouva la clé de laiton, encore chaude.',
          'Une étiquette pendait à l’anneau. Mara essaya la clé sur la porte bleue. Derrière, des gens aux chaussures trempées attendaient en silence.',
        ]
      : i === 5
        ? lines
        : [book, title, excerpts[i]!];
  const snapshot: DocumentSnapshot = {
    version: documentVersion,
    profile: 'text',
    doc: {
      type: 'doc',
      content: text.map((value) => ({
        type: 'paragraph',
        attrs: { id: 'paragraph' },
        content: [{ type: 'text', text: value }],
      })),
    },
  };
  const resolve = async () => {
    const document = await createIllustrativeBookDocument(snapshot, revisionId);
    const target = { catalogueId, documentId: id(base + 5), revisionId, sha256: document.sha256 };
    const occurrence = {
      occurrenceId,
      parentId: null,
      position: 0,
      kind: 'chapter',
      availability: 'available',
      title,
      selectedLanguage: language,
      target,
    };
    const address = {
      catalogueId,
      publicationRevisionId,
      occurrenceId,
      bodyLanguage: language,
      targetDocumentId: target.documentId,
      targetRevisionId: revisionId,
      targetSha256: target.sha256,
      documentPosition: { blockId: revisionId + '-3', offset: 0 },
    };
    return { document, occurrence, address };
  };
  return { entry, book, resolve, occurrenceId, base };
});
type Scenario = {
  savedRelease: string;
  withdrawn?: boolean;
  metadataBeforeWithdrawal?: number;
  translationWithdrawn?: boolean;
  movedBookmark?: boolean;
  removed?: boolean;
  sameName?: boolean;
  interruptRemoval?: boolean;
  removals: Map<string, string>;
  empty?: boolean;
  failure?: boolean;
  denied?: boolean;
  reads: number;
  bodies: string[];
};
let active: (Scenario & { reader: string }) | undefined;
export function preparePassageDirectory(reader = chapterReaderId) {
  const fixture = {
    reader,
    savedRelease: groups[5]!.entry.publicationRevisionId,
    reads: 0,
    bodies: [],
    removals: new Map<string, string>(),
  };
  active = fixture;
  return () => {
    if (active === fixture) active = undefined;
  };
}
export function passageScenario() {
  if (!active) throw new Error('Missing passage directory fixture');
  return active;
}
const admitted = (request: Request) =>
  !active?.denied &&
  request.headers.get('authorization') === 'Bearer recorded-story-token' &&
  storyAccountId() === active?.reader;

function catalogue({ entry, book, resolve, occurrenceId, base }: (typeof groups)[number]): FakeRoute {
  const { catalogueId, publicationRevisionId } = entry;
  return {
    method: 'GET',
    path: new RegExp(
      `^/v1/hostedCatalogues/${catalogueId}(/children|/outline|/occurrences/${occurrenceId}(?:/(metadata|body|languages|navigation))?)?$`,
    ),
    story: async ({ request, match }) => {
      if (!active) return;
      const query = new URL(request.url).searchParams;
      const revisionId = query.get('revisionId') ?? id(base + 6);
      const earlier = revisionId === publicationRevisionId;
      if (
        (active.translationWithdrawn && entry === groups[6]!.entry) ||
        active.withdrawn ||
        (!earlier && revisionId !== id(base + 6))
      )
        return { status: 404, code: 'not_found' };
      const identity = { kind: 'publication', catalogueId, revisionId, sourceRevisionId: id(base + (earlier ? 7 : 8)) };
      if (!match?.[1]) return { status: 200, ...identity, title: book };
      const { document, occurrence } = await resolve();
      if (match[1] === '/children' || match[1] === '/outline') {
        const added = { ...occurrence, occurrenceId: id(base + 9), position: 1, title: 'The return ticket' };
        return { status: 200, ...identity, items: earlier ? [occurrence] : [occurrence, added], nextCursor: null };
      }
      if (match[2] === 'navigation') return { status: 200, ...identity, items: [], nextCursor: null };
      if (match[2] === 'metadata') {
        if (active.metadataBeforeWithdrawal === 0) return { status: 403, code: 'denied' };
        if (active.metadataBeforeWithdrawal !== undefined) active.metadataBeforeWithdrawal--;
        return { status: 200, ...identity, occurrence };
      }
      if (match[2] === 'languages')
        return {
          status: 200,
          ...identity,
          occurrenceId,
          items: [
            {
              language: occurrence.selectedLanguage,
              title: occurrence.title,
              target: occurrence.target,
              isDefault: true,
            },
          ],
          nextCursor: null,
        };
      active.bodies.push(revisionId);
      return { status: 200, ...identity, occurrence, document, selectedLanguage: occurrence.selectedLanguage };
    },
  };
}

function bookmarkRows(group: (typeof groups)[number], scenario: Scenario) {
  if (scenario.empty || (scenario.removed && group === groups[5])) return [];
  const rows = [...group.entry.rows];
  if (scenario.sameName && group === groups[0]) rows.push({ ...rows[0]!, id: id(group.base + 9) });
  return rows.filter((row) => !scenario.removals.has(row.id));
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/libraryPassageBookmarks:remove',
    story: async ({ request }) => {
      const scenario = active;
      if (!scenario) return;
      if (!admitted(request)) return { status: 403, code: 'denied' };
      const key = request.headers.get('idempotency-key');
      const { catalogueId, publicationRevisionId, id } = (await request.json()) as Record<string, string>;
      const group = groups.find(
        ({ entry }) => entry.catalogueId === catalogueId && entry.publicationRevisionId === publicationRevisionId,
      );
      if (!key || !id || !group) return { status: 400, code: 'invalid_request' };
      const receipt = scenario.removals.get(id);
      if (receipt && receipt !== key) return { status: 422, code: 'idempotency_conflict' };
      if (!receipt && !bookmarkRows(group, scenario).some((row) => row.id === id))
        return { status: 404, code: 'not_found' };
      scenario.removals.set(id, key);
      if (scenario.interruptRemoval) {
        scenario.interruptRemoval = false;
        return { status: 503, code: 'unavailable' };
      }
      return { status: 200, state: 'ready' };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryPassageBookmarks/directory',
    story: ({ request }) => {
      if (!active) return;
      if (!admitted(request)) return { status: 403, code: 'denied' };
      if (active.empty) return { status: 200, items: [], nextCursor: null };
      const continuation = new URL(request.url).searchParams.get('cursor');
      if (continuation && continuation !== cursor) return { status: 400, code: 'invalid_cursor' };
      if (active.failure) return { status: 503, code: 'unavailable' };
      const scenario = active;
      const available = groups
        .map((group) => ({ ...group.entry, rows: bookmarkRows(group, scenario) }))
        .filter((entry) => entry.rows.length > 0);
      return {
        status: 200,
        items: available.slice(continuation ? 4 : 0, continuation ? 8 : 4),
        nextCursor: continuation || available.length <= 4 ? null : cursor,
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/libraryPassageBookmarks',
    story: async ({ request }) => {
      if (!active) return;
      if (!admitted(request)) return { status: 403, code: 'denied' };
      const query = new URL(request.url).searchParams;
      const group = groups.find(
        ({ entry }) =>
          entry.catalogueId === query.get('catalogueId') &&
          entry.publicationRevisionId === query.get('publicationRevisionId'),
      );
      if (!group) return { status: 404, code: 'not_found' };
      active.reads++;
      const rows = bookmarkRows(group, active);
      const { address } = await group.resolve();
      // The old paragraph still exists, but the bookmark now points one paragraph earlier.
      if (active?.movedBookmark && group === groups[0])
        address.documentPosition.blockId = address.targetRevisionId + '-2';
      return {
        status: 200,
        state: 'ready',
        rows: rows.map((row) => ({
          ...row,
          address:
            row.id === group.entry.rows[0]!.id
              ? address
              : { ...address, documentPosition: { blockId: address.targetRevisionId + '-2', offset: 0 } },
        })),
      };
    },
  },
  ...groups.map(catalogue),
];
