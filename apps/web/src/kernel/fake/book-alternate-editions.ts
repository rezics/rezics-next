import { documentVersion, serializeDocument } from '@rezics/document';
import type { HostedOccurrence } from '../../books/reader/native-api';
import type { FakeRoute } from '../fake-modules';
import { catalogueStressId as id } from '../fixtures/book-catalogue-stress';
import { bookShort } from '../fixtures/book-showcase';

const departure = ['Departure', 'The pilot put out before the tide turned.'];
const scout = ['Return', 'The scout returned on foot. She brought a piece of blue sailcloth.'];
const winter = ['Winter', 'The first snow erased the path to the lighthouse.'];
const arrival = 'The ship arrived at noon under a single blue sail.';
const crossing = [
  'At dawn the ferry was still tied up. The pilot had left a pencilled note under the bell, a list of names and the hours at which to expect them.',
  'There was a mark beside the last name. Marta rubbed it with her thumb and came away with a little black crescent under the nail.',
  'The first passengers came down to the quay in pairs. Each carried a basket, a blanket and a small parcel bound in string.',
  'A boy asked if the wind would hold. Marta gave him the paper flag from her desk and showed him how to read it.',
  'By eleven the crowd stretched back to the market. Nobody wanted to lose a place in line for the sake of a better view.',
  'A whistle sounded beyond the breakwater. For the first time in weeks the gulls rose together from the old pier.',
  arrival,
  'Nobody on the pier moved. The blue was the same as the scrap of cloth in the scout’s bag, right down to the white stripe at the seam.',
  'Marta went down the steps. The pilot stood at the rail, holding a small brass bell in one hand and a coil of rope in the other.',
  'She caught the rope on the second throw. The boy ran forward and together they made the line fast.',
  'One by one the names on the paper became faces. Each passenger was handed a parcel and shown the way to the waiting ferry.',
  'At last the pilot came ashore. Marta asked about the mark beside his name.',
  '“That was where I meant to put the day,” he said. “I had no idea which day it would be.”',
  'He rang the little bell. The last passenger, an old woman carrying an empty basket, stepped out of the shadow of the sail.',
  'Marta folded the paper and slipped it into her pocket. The last ferry was ready to go.',
];
const serial = [departure, scout, ['Return', ...crossing], winter];
const revised = [
  departure,
  scout,
  winter,
  [
    'Return',
    'The revised log begins a day earlier. The ship lay at anchor outside the harbour, waiting for a pilot.',
    arrival,
  ],
];
const archive = Array.from({ length: 21 }, (_, index) =>
  index === 20
    ? ['Return', 'The ship returned in the last letter.']
    : ['Letter ' + (index + 1), 'The pilot wrote to Marta from the strait.'],
);

function edition(base: number, name: string, chapters: string[][]) {
  const identity = {
    catalogueId: id(base),
    kind: 'publication',
    revisionId: id(base + 1),
    sourceRevisionId: id(base + 2),
  } as const;
  const threadId = id(base + 3);
  const title = bookShort.label + ' · ' + name;
  async function chapter(position: number) {
    const [heading, ...paragraphs] = chapters[position]!;
    const canonical = serializeDocument({
      version: documentVersion,
      profile: 'text',
      doc: {
        type: 'doc',
        content: paragraphs.map((text, index) => ({
          type: 'paragraph',
          attrs: { id: text === arrival && chapters === serial ? 'arrival' : 'paragraph-' + (index + 1) },
          content: [{ type: 'text', text }],
        })),
      },
    });
    const bytes = new TextEncoder().encode(canonical);
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const occurrence = {
      occurrenceId: id(base + 10 + position),
      kind: 'chapter',
      parentId: null,
      availability: 'available',
      position,
      title: heading!,
      selectedLanguage: 'en',
      target: { threadId, postId: id(base + 40 + position), revisionId: id(base + 70 + position), sha256 },
    } satisfies HostedOccurrence;
    return {
      occurrence,
      document: {
        encoding: 'base64',
        canonicalBytes: btoa(String.fromCharCode(...bytes)),
        sha256,
        authorId: id(base + 4),
        licence: 'CC0-1.0',
      },
    };
  }
  return {
    identity,
    title,
    threadId,
    chapter,
    chapters,
    index: (occurrence: string) => chapters.findIndex((_, i) => id(base + 10 + i) === occurrence),
  };
}

const original = edition(975_100, 'Original serial', serial);
const revision = edition(975_200, 'Revised edition', revised);
const letters = edition(975_300, 'Letters from the strait', archive);
export type ReaderEditionCase = 'available' | 'single' | 'interrupted' | 'withdrawn';
let active: { mode: ReaderEditionCase; withdrawn: boolean } | undefined;
export function prepareReaderEditions(mode: ReaderEditionCase) {
  const visit = { mode, withdrawn: false };
  active = visit;
  return () => {
    if (active === visit) active = undefined;
  };
}

const available = () => (active?.mode === 'single' ? [original] : [original, revision, letters]);
export function originalWithdrawn(catalogueId: string) {
  return active?.withdrawn && catalogueId === original.identity.catalogueId;
}
export async function editionChapter(occurrence?: string) {
  const book = occurrence ? available().find((book) => book.index(occurrence) >= 0) : original;
  if (!book || originalWithdrawn(book.identity.catalogueId)) return;
  const {
    occurrence: { selectedLanguage, ...chapter },
  } = await book.chapter(occurrence ? book.index(occurrence) : 1);
  return { publication: book.identity, metadata: { ...chapter, bodyLanguage: selectedLanguage } };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/' + bookShort.id + '/hostedCatalogues',
    story: () => {
      if (!active) return;
      return {
        status: 200,
        subjectId: bookShort.id,
        items: available()
          .filter((book) => !originalWithdrawn(book.identity.catalogueId))
          .map(({ identity, title, threadId }) => ({ ...identity, title, threadId })),
        nextCursor: null,
      };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/hostedCatalogues\/([^/]+)(\/children|\/outline|\/occurrences\/([^/]+)(?:\/(metadata|navigation|body|languages))?)?$/,
    story: async ({ match, request }) => {
      const visit = active;
      if (!visit) return;
      const book = available().find((book) => book.identity.catalogueId === match?.[1]);
      if (!book) return;
      const { identity, title, chapter, chapters } = book;
      const query = new URL(request.url).searchParams;
      const missing = { status: 404, code: 'not_found' };
      if (
        originalWithdrawn(identity.catalogueId) ||
        (query.has('revisionId') && query.get('revisionId') !== identity.revisionId)
      )
        return missing;
      const result = { status: 200, ...identity };
      if (!match?.[2]) return { ...result, title };
      if (!match[3]) {
        if (book === revision && visit.mode === 'interrupted') {
          visit.mode = 'available';
          return { status: 503, code: 'unavailable' };
        }
        const start = Number(query.get('cursor') ?? 0);
        const end = start + Number(query.get('limit') ?? 20);
        return {
          ...result,
          items: await Promise.all(
            chapters.slice(start, end).map(async (_, i) => (await chapter(start + i)).occurrence),
          ),
          nextCursor: end < chapters.length ? String(end) : null,
        };
      }
      const index = book.index(match[3]);
      if (index < 0) return missing;
      const { occurrence, document } = await chapter(index);
      if (match[4] === 'metadata') return { ...result, occurrence };
      if (match[4] === 'navigation') {
        const previous = query.get('direction') === 'previous';
        const next = index + (previous ? -1 : 1);
        return {
          ...result,
          ...(previous && { originChapter: index + 1 }),
          items: chapters[next] ? [(await chapter(next)).occurrence] : [],
          nextCursor: null,
        };
      }
      if (match[4] === 'languages')
        return {
          ...result,
          occurrenceId: match[3],
          items: [{ language: 'en', title: occurrence.title, target: occurrence.target, isDefault: true }],
          nextCursor: null,
        };
      if (visit.mode === 'withdrawn' && book === revision) visit.withdrawn = true;
      return { ...result, occurrence, document, ...(match[4] === 'body' && { selectedLanguage: 'en' }) };
    },
  },
];
