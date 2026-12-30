import { documentVersion, fromMarkdown, serializeDocument } from '@rezics/document';
import { isLocale } from '../../paraglide/runtime.js';
import { bodySearch, hostedBookHref } from '../../books/reader/address';
import { parseHostedBookDocument } from '../../books/reader/native-mapper';
import { createIllustrativeBookBody, registerChapters } from '../../books/reader/illustrative-source';
import { courtyardChapter, registerChapter } from '../fixtures/book-reading-samples';
import { releaseStoryChapter } from './hosted-book-release-story';
import type { HostedDiscoveryPage } from '../../books/reader/discovery';
import type { HostedOccurrence, HostedResolution, HostedRevision } from '../../books/reader/native-api';
import {
  catalogueStressChapterTitle,
  catalogueStressId,
  catalogueStressPartLabel,
  catalogueStressSeries,
  catalogueStressVolume,
  catalogueStressVolumeSubject,
  harborBook,
  novelCatalogueStress,
  type CatalogueStressSeries,
} from '../fixtures/book-catalogue-stress';
import {
  atlasEditions,
  bookSeries,
  bookSummary,
  isBookShowcase,
  seriesVolumes,
  tideSeries,
} from '../fixtures/book-showcase';
import { isRecord, languageList } from './languages';
import {
  classicBook,
  classicSummary,
  isClassicBookSubject,
  redChamberChapterId,
  redChamberHostedPosition,
} from '../fixtures/classic-books';
import redChamberContents from '../../../../../fixtures/literature/red-chamber-contents.json';
import accounts from '../recorded/accounts.json';
import { storyAccountId } from './identities';
import type { FakeRoute } from '../fake-modules';

const chamberBook = classicBook('dream-of-the-red-chamber');
const chamberId = chamberBook.id;
const illustration = chamberBook.cover!;
const chamber = {
  id: chamberId,
  kind: 'classic',
  label: classicSummary(chamberId).label.value,
  volumeCount: 1,
  chaptersPerVolume: redChamberContents.chapters.length,
} as const;
// The series and its individual works publish the same chapters at different addresses.
const tide = {
  ...bookSeries,
  kind: 'tide',
  volumeCount: seriesVolumes.length,
  chaptersPerVolume: 2,
} as const;
let readingEditions: { originals: boolean } | undefined;
export function prepareAtlasEditions(originals = false) {
  const visit = { originals };
  readingEditions = visit;
  return () => {
    if (readingEditions === visit) readingEditions = undefined;
  };
}

const serial = {
  id: atlasEditions[0].id,
  kind: 'serial',
  label: '借りた日々の地図帳 · Web serial',
  volumeCount: 1,
  chaptersPerVolume: 2,
  chapters: [
    ['出発', '出発の朝、ソラは空白の地図を広げた。昨日までそこにあった港が消えていた。'],
    ['帰港', '潮が引くと、港の形をした白い紙が一枚、舟の底に残った。'],
  ],
} as const;
const bunko = {
  id: atlasEditions[1].id,
  kind: 'bunko',
  label: '借りた日々の地図帳 · Bunko edition',
  volumeCount: 1,
  chaptersPerVolume: 3,
  chapters: [
    [
      '帰港',
      [
        '十年ぶりに帰った港には、古い地図を売る店が一軒だけ残っていた。',
        '店の前で、ソラは鞄から小さな鍵を取り出した。父が最後の手紙に同封していたものだ。',
        '鍵は店の扉には合わなかった。店主は笑って、奥から小さな木箱を持ってきた。',
        '箱の中には、ソラが子供のころに描いた港の地図が一枚、折りたたんであった。',
        '桟橋も、魚市場も、坂の上の郵便局も、覚えていた通りに赤い色鉛筆で描いてある。',
        'ところが、沖に浮かぶ小さな島だけは、細い青い線で縁取られていた。',
        '「この島、私が描いたんじゃありません」',
        '店主は黙って窓を開けた。潮の匂いに混じって、遠くから船の汽笛が聞こえてきた。',
        '「君のお父さんは、帰ってくるたびにここで青い鉛筆を一本買っていったよ」',
        'ソラは地図を光に透かしてみた。島の輪郭の下に、いくつもの古い線が重なっている。',
        'いちばん小さい輪のそばに、父の字で、ソラの生まれた日が書いてあった。',
        '指で線をなぞっていると、店先で自転車のベルが鳴った。郵便屋が封筒を一つ差し出した。',
        '宛名はソラだった。裏には、青い鉛筆で描かれた島と、今朝の日付があった。',
        'ソラは封筒を開けずに鞄にしまった。港を出る朝の船には、まだ間に合う。',
      ].join('\n\n'),
    ],
    ['番外編 · 余白の手紙', '父の手紙は、地図の余白に小さな字で書かれていた。'],
    ['出発', '出発の朝、ソラは父の手紙を折って舟にした。最初の波がそれを運んでいった。'],
  ],
} as const;

// A separate manuscript release extends the voyage with a logbook and five letters.
const bunkoSample = { ...bunko, original: true };
const logbook = {
  ...serial,
  kind: 'logbook',
  original: true,
  chaptersPerVolume: 80,
  chapters: [
    serial.chapters[0],
    ...range(1, 73).map(
      (day) => [`航海日誌 · ${day}日目`, `出港から${day}日目。ソラは今日の海の色を地図の隅に塗った。`] as const,
    ),
    serial.chapters[1],
    ...range(1, 5).map((n) => [`番外編 · 手紙 ${n}`, `帰港から${n}日後、潮の香りがする封筒が届いた。`] as const),
  ],
} as const;

const tideChapters = [
  [
    'The borrowed morning',
    'At first light the mapmaker found a day tucked into the crease of her chart. It was a Tuesday. She remembered lending it to her father before his last voyage.',
  ],
  [
    'A street at low tide',
    'Eda waited until the water slipped off the cobbles. The name on the street sign was hers, in a handwriting she knew from the backs of old photographs.',
  ],
  [
    'The windfall',
    'Every autumn a pear fell for each ship due home. By noon the ground was gold, but the horizon was still empty.',
  ],
  [
    'A berth among the branches',
    'A mast broke through the apple blossom. The gardener stood on the ladder and took the line, just as her mother had shown her.',
  ],
  [
    'Postmark in salt',
    'All the letters came back white. Holding the paper over a kettle, the postman watched an address bloom in blue ink.',
  ],
  [
    'The lantern boat',
    'The last post went out by lantern boat. Eda handed over a single envelope, still warm from the steam.',
  ],
  [
    'The missing crossing',
    'March had thirty days in the ferry ledger. On the last page a single passenger had paid for a crossing in both directions.',
  ],
  [
    'A year on the water',
    'On the first day of the new year the ferryman set down his oars. Along the quay the families had gathered, each carrying a map of a different town.',
  ],
] as const;
let tideVisit: object | undefined;
export function prepareTideArchive() {
  const visit = {};
  tideVisit = visit;
  return () => {
    if (visit === tideVisit) tideVisit = undefined;
  };
}

let publicationChoices: { subject: string } | undefined;
export function preparePublicationChoices(subject: string) {
  const visit = { subject };
  publicationChoices = visit;
  const release = subject === bookSeries.id ? prepareTideArchive() : undefined;
  return () => {
    release?.();
    if (publicationChoices === visit) publicationChoices = undefined;
  };
}

const language = (request: Request) => request.headers.get('accept-language')?.split(',')[0]?.trim() ?? 'en';

type Catalogue = {
  series: CatalogueStressSeries | typeof chamber | typeof tide | typeof serial | typeof bunko | typeof logbook;
  volume: number | null;
  subject: string;
  revision: HostedRevision;
  threadId: string | null;
  index: number;
};
type Placement = { id: string; parent: string | null; ordinal: number } & (
  | { kind: 'part'; title: string }
  | { kind: 'chapter'; chapter: number; sequence: number }
);
type ChapterPlacement = Extract<Placement, { kind: 'chapter' }>;

function range(start: number, length: number) {
  return Array.from({ length }, (_, index) => start + index);
}

const books = [...catalogueStressSeries, chamber, tide, serial, bunko, logbook, bunkoSample];
const catalogues = books.flatMap((series, seriesIndex) =>
  range(0, series.kind === 'classic' || 'chapters' in series ? 1 : series.volumeCount + 1).map((volume): Catalogue => {
    const index = seriesIndex * 30 + volume;
    const subject =
      !volume || series.kind === 'classic' || 'chapters' in series
        ? series
        : series.kind === 'tide'
          ? { id: seriesVolumes[volume - 1]!.id, label: seriesVolumes[volume - 1]!.labels.en! }
          : catalogueStressVolumeSubject(series, volume);
    return {
      subject: subject.id,
      series,
      volume: volume || null,
      index,
      revision: {
        catalogueId: catalogueStressId(1000 + index),
        revisionId: catalogueStressId(2000 + index),
        sourceRevisionId: catalogueStressId(3000 + index),
        title: subject.label,
        kind: 'publication',
      },
      threadId: 'original' in series ? null : catalogueStressId(4000 + index),
    };
  }),
);
const catalogueBySubject = new Map(catalogues.filter((book) => book.threadId).map((book) => [book.subject, book]));
const originalBySubject = new Map(catalogues.filter((book) => !book.threadId).map((book) => [book.subject, book]));
const catalogueById = new Map(catalogues.map((catalogue) => [catalogue.revision.catalogueId, catalogue]));

export type SerialVisit =
  | 'appended'
  | 'waiting'
  | 'withdrawn'
  | 'interrupted'
  | 'backlog'
  | 'correction'
  | 'prequel'
  | 'expired';
const serialSubject = catalogueStressVolumeSubject(novelCatalogueStress, 1).id;
const serialBook = catalogueBySubject.get(serialSubject)!;
const previousSerial = {
  ...serialBook,
  revision: {
    ...serialBook.revision,
    revisionId: catalogueStressId(980001),
    sourceRevisionId: catalogueStressId(980002),
  },
};
const extendedSerial = { ...serialBook };
const backlog = { ...serialBook };
const prequel = {
  ...serialBook,
  revision: {
    ...serialBook.revision,
    revisionId: catalogueStressId(980008),
    sourceRevisionId: catalogueStressId(980009),
  },
};
const prologue = new Map([
  [41, 'Prequel · A winter timetable'],
  [42, 'Prologue · The first train'],
  [43, 'Letter from the coast'],
]);
const corrected = {
  ...serialBook,
  revision: {
    ...serialBook.revision,
    revisionId: catalogueStressId(980003),
    sourceRevisionId: catalogueStressId(980004),
  },
};
let serialVisit: { mode: SerialVisit; pendingCorrection: boolean } | undefined;
export function prepareSerialChapters(mode: SerialVisit) {
  const visit = { mode, pendingCorrection: mode === 'correction' };
  serialVisit = visit;
  return () => {
    if (serialVisit === visit) serialVisit = undefined;
  };
}

function storyCatalogue(subject: string) {
  if (serialVisit && subject === serialSubject) {
    if (serialVisit.mode === 'prequel' || serialVisit.mode === 'expired') return prequel;
    if (serialVisit.mode === 'correction') return serialVisit.pendingCorrection ? backlog : corrected;
    return serialVisit.mode === 'waiting' ? previousSerial : serialVisit.mode === 'backlog' ? backlog : extendedSerial;
  }
  const original = readingEditions?.originals ? originalBySubject.get(subject) : undefined;
  return original ?? catalogueBySubject.get(subject);
}

let chapterNumbers: object | undefined;
/** In the mixed Library, several different books simply call the second chapter “Chapter 2”. */
export function prepareNumberedChapters() {
  const visit = {};
  chapterNumbers = visit;
  return () => {
    if (chapterNumbers === visit) chapterNumbers = undefined;
  };
}

/** The reader and Library fixtures disclose the same placement in the same publication. */
export async function savedStoryChapter(
  subject: string,
  occurrenceId: string | number,
  request: Request,
  release?: string,
) {
  const catalogue =
    serialVisit && subject === serialSubject && (occurrenceId === 4 || release === previousSerial.revision.revisionId)
      ? previousSerial
      : storyCatalogue(subject);
  if (!catalogue) return;
  const placements = cataloguePlacements(catalogue);
  const placement =
    typeof occurrenceId === 'number' ? placements.chapters[occurrenceId - 1] : placements.byId.get(occurrenceId);
  if (placement?.kind !== 'chapter') return;
  const metadata = await occurrence(catalogue, placement, request);
  if (metadata.availability !== 'available' || metadata.kind !== 'chapter') return;
  const { selectedLanguage, ...chapter } = metadata;
  return {
    publication: catalogue.revision,
    metadata: { ...chapter, ...(selectedLanguage ? { bodyLanguage: selectedLanguage } : {}) },
  };
}

function placementsFor(catalogue: Catalogue) {
  const { series, index } = catalogue;
  const volumes = catalogue.volume === null ? range(1, series.volumeCount) : [catalogue.volume];
  const placementId = (n: number) => catalogueStressId(100_000 + index * 2_000 + n);
  const placements: Placement[] = [];
  const chapters: ChapterPlacement[] = [];

  for (const volume of volumes) {
    const volumeId =
      catalogue.volume === null && (series.kind === 'novel' || series.kind === 'tide') ? placementId(volume) : null;
    if (volumeId)
      placements.push({
        kind: 'part',
        id: volumeId,
        parent: null,
        ordinal: volume - 1,
        title: series.kind === 'tide' ? seriesVolumes[volume - 1]!.labels.en! : catalogueStressVolume(volume),
      });

    const sections =
      catalogue === previousSerial
        ? [4]
        : catalogue === extendedSerial
          ? [5]
          : series.kind === 'novel'
            ? [24, series.chaptersPerVolume - 24]
            : [series.chaptersPerVolume];
    let first = (volume - 1) * series.chaptersPerVolume + 1;
    for (const [partIndex, length] of sections.entries()) {
      const partId = series.kind === 'novel' ? placementId(50 + volume * 2 + partIndex) : null;
      if (partId)
        placements.push({
          kind: 'part',
          id: partId,
          parent: volumeId,
          ordinal: partIndex,
          title: catalogueStressPartLabel(partIndex + 1),
        });
      const numbers = range(first, length);
      if (catalogue === prequel && first === 1) numbers.unshift(...prologue.keys());
      for (const [index, chapter] of numbers.entries()) {
        const placement: ChapterPlacement = {
          kind: 'chapter',
          sequence: chapters.length,
          id: placementId(200 + chapter),
          parent: partId ?? volumeId,
          ordinal: partId || catalogue.volume ? index : chapter - 1,
          chapter,
        };
        placements.push(placement);
        chapters.push(placement);
      }
      first += length;
    }
  }

  return {
    chapters,
    byId: new Map(placements.map((placement) => [placement.id, placement])),
    byParent: Map.groupBy(placements, (placement) => placement.parent),
  };
}

type CataloguePlacements = ReturnType<typeof placementsFor>;
const cachedPlacements = new Map<Catalogue, CataloguePlacements>();

function cataloguePlacements(catalogue: Catalogue): CataloguePlacements {
  const known = cachedPlacements.get(catalogue);
  if (known) return known;
  const generated = placementsFor(catalogue);
  cachedPlacements.set(catalogue, generated);
  return generated;
}

type ChapterBody = {
  target: Extract<
    Extract<HostedOccurrence, { kind: 'chapter'; availability: 'available' }>['target'],
    { postId: string }
  >;
  document: NonNullable<HostedResolution['document']>;
};
const generatedChapters = new Map<string, Promise<ChapterBody>>();
const offsets = { novel: 0, manga: 2_000, classic: 4_000, tide: 6_000, serial: 8_000, logbook: 8_500, bunko: 9_000 };
const threadId = (kind: keyof typeof offsets) => catalogueStressId(5_000 + offsets[kind]);

// Short excerpts follow the eight repeating chapter titles of After the Last Tram.
const tramExcerpts = [
  'The last tram was heading north. Nao checked the map again. Until tonight every line had ended at the river.',
  'In the margin, in the same small hand that had numbered the stations, someone had written Kiri’s name.',
  'They took the long way through town so that Nao could count the lights in the windows. One went out each time the conductor rang the bell.',
  'At first light the tracks turned silver. Kiri held the photograph up to the window and watched the rails meet their reflection.',
  'At the end of the line Kiri stepped onto the platform and held out a hand. “Wait,” Nao said. In the photograph they were both still on the tram.',
  'Beyond the old crossing stood a row of signal lamps. Nao could hear the clicking of a camera as each one lit up.',
  'The rain drummed on the station roof. Kiri spread the damp timetable across the bench and traced a message in the running ink.',
  'The map of the outer district had one more fold. Behind it Nao found a pencilled path from the last stop to the observatory.',
];

function chapterBody(catalogue: Catalogue, number: number): Promise<ChapterBody> {
  const { series } = catalogue;
  const revised = catalogue === corrected && number === 7;
  const key = `${series.kind}:${number}:${revised}`;
  const existing = generatedChapters.get(key);
  if (existing) {
    generatedChapters.delete(key);
    generatedChapters.set(key, existing);
    return existing;
  }
  const create = async (): Promise<ChapterBody> => {
    const offset = offsets[series.kind];
    const courtyard = series.kind === 'classic' ? courtyardChapter(number, illustration.media) : undefined;
    const text =
      series.kind === 'novel'
        ? registerChapter(number, registerChapters[number - 1] ?? [])
        : series.kind === 'bunko' && number === 1
          ? series.chapters[0][1]
          : number === 3
            ? courtyard?.join('\n\n')
            : undefined;
    if (text) {
      const { exact, exactDocument } = await createIllustrativeBookBody(
        fromMarkdown(revised ? text + '\n\nThe bell had sounded once, just before dawn.' : text, 'blocks'),
        catalogueStressId(10_000 + offset + number),
        catalogueStressId(revised ? 980007 : 20_000 + offset + number),
      );
      return {
        target: { threadId: threadId(series.kind), ...exact },
        document: exactDocument,
      };
    }
    const paragraphs = courtyard ?? [
      'chapters' in series
        ? series.chapters[number - 1]![1]
        : series.kind === 'tide'
          ? tideChapters[number - 1]![1]
          : tramExcerpts[(number - 1) % tramExcerpts.length]!,
    ];
    const firstBlock = catalogueStressId(30_000 + offset + number);
    const canonical = serializeDocument({
      version: documentVersion,
      profile: 'text',
      doc: {
        type: 'doc',
        content: paragraphs.map((text, index) => ({
          type: 'paragraph',
          attrs: { id: index ? `${firstBlock}-${index}` : firstBlock },
          content: [{ type: 'text', text }],
        })),
      },
    });
    const bytes = new TextEncoder().encode(canonical);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(digest, (value) => value.toString(16).padStart(2, '0')).join('');
    return {
      target: {
        threadId: threadId(series.kind),
        postId: catalogueStressId(10_000 + offset + number),
        revisionId: catalogueStressId(20_000 + offset + number),
        sha256,
      },
      document: {
        encoding: 'base64',
        canonicalBytes: bytes.toBase64(),
        sha256,
        authorId: catalogueStressId(5_001 + offset),
        licence: 'CC0-1.0',
      },
    };
  };
  // Keep one full contents response (20 targets) plus the current chapter and its neighbours.
  if (generatedChapters.size >= 24) generatedChapters.delete(generatedChapters.keys().next().value!);
  const generated = create();
  generatedChapters.set(key, generated);
  return generated;
}

async function occurrence(catalogue: Catalogue, placement: Placement, request: Request): Promise<HostedOccurrence> {
  const slot = { occurrenceId: placement.id, parentId: placement.parent, position: placement.ordinal };
  if (placement.kind === 'part')
    return { ...slot, kind: 'part', title: placement.title, target: null, availability: 'available' };
  const { target } = await chapterBody(catalogue, placement.chapter);
  return {
    ...slot,
    kind: 'chapter',
    title:
      'chapters' in catalogue.series
        ? catalogue.series.chapters[placement.chapter - 1]![0]
        : chapterNumbers && placement.chapter === 2
          ? 'Chapter 2'
          : catalogue.series.kind === 'classic'
            ? classicSummary(redChamberChapterId(placement.chapter), language(request)).label.value
            : catalogue.series.kind === 'tide'
              ? tideChapters[placement.chapter - 1]![0]
              : (catalogue === prequel && prologue.get(placement.chapter)) ||
                catalogueStressChapterTitle(catalogue.series, placement.chapter),
    ...('chapters' in catalogue.series && { selectedLanguage: 'ja' }),
    target: catalogue.threadId
      ? target
      : {
          catalogueId: catalogue.revision.catalogueId,
          documentId: target.postId,
          revisionId: target.revisionId,
          sha256: target.sha256,
        },
    availability: 'available',
  };
}

const cursors = new Map<string, { catalogue: Catalogue; parent: string | null; start: number }>();

function nextCursor(catalogue: Catalogue, parent: string | null, start: number): string {
  const cursor = crypto.randomUUID();
  if (cursors.size >= 256) cursors.delete(cursors.keys().next().value!);
  cursors.set(cursor, { catalogue, parent, start });
  return cursor;
}

function publication(catalogue: Catalogue) {
  const { title: _title, ...identity } = catalogue.revision;
  return identity;
}

function revisionFor(catalogue: Catalogue, request: Request) {
  if (catalogue.series.kind === 'tide')
    return { ...catalogue.revision, title: bookSummary(catalogue.subject, language(request)).label.value };
  return catalogue.series.kind === 'classic'
    ? { ...catalogue.revision, title: classicSummary(chamberId, language(request)).label.value }
    : catalogue.revision;
}

const discovery: NonNullable<FakeRoute['story']> = async ({ match, request }) => {
  const subjectId = match?.[1];
  if (subjectId === harborBook.id) {
    const { identity, occurrence } = await releaseStoryChapter('current');
    return {
      status: 200,
      subjectId,
      items: [{ ...identity, title: harborBook.label, threadId: occurrence.target.threadId }],
      nextCursor: null,
    };
  }
  if (!subjectId || (!isBookShowcase(subjectId) && !isClassicBookSubject(subjectId))) return;
  if (publicationChoices?.subject === bookSeries.id && subjectId === bookSeries.id) {
    const items = catalogues
      .filter((row) => row.series.kind === 'tide' && row.volume)
      .map((row) => ({ ...revisionFor(row, request), threadId: row.threadId }));
    return { status: 200, subjectId, items, nextCursor: null };
  }
  const catalogue = storyCatalogue(subjectId);
  if (
    catalogue &&
    subjectId === serialSubject &&
    serialVisit &&
    new URL(request.url).searchParams.has('includeLatestChapter')
  ) {
    const number = serialVisit.mode === 'waiting' || serialVisit.mode === 'withdrawn' ? 4 : 5;
    const chapter = cataloguePlacements(catalogue).chapters[number - 1]!;
    const row = await occurrence(catalogue, chapter, request);
    if (row.kind !== 'chapter' || row.availability !== 'available' || !('postId' in row.target)) return;
    const { threadId, ...body } = row.target;
    return {
      status: 200,
      subjectId,
      items: [
        {
          ...catalogue.revision,
          threadId,
          latestChapter: {
            title: row.title,
            occurrenceId: row.occurrenceId,
            language: null,
            body,
            releasedAt: number === 4 ? '2026-11-11T17:00:00Z' : '2026-11-18T17:00:00Z',
          },
        },
      ],
      nextCursor: null,
    };
  }
  const items: HostedDiscoveryPage['items'] =
    catalogue &&
    (catalogue.series.kind !== 'tide' || tideVisit) &&
    (!('chapters' in catalogue.series) || readingEditions)
      ? [{ ...revisionFor(catalogue, request), kind: 'publication', threadId: catalogue.threadId }]
      : [];
  return { status: 200, subjectId, items, nextCursor: null };
};

const readPublication: NonNullable<FakeRoute['story']> = async ({ match, request }) => {
  let catalogue = catalogueById.get(match?.[1] ?? '');
  if (serialVisit && catalogue === serialBook) {
    const release = new URL(request.url).searchParams.get('revisionId');
    if (serialVisit.mode === 'interrupted' && !release && match?.[4] === 'metadata') {
      serialVisit.mode = 'appended';
      return { status: 503, code: 'unavailable' };
    }
    // Publish a correction while the reader has seven open. Its pinned release remains readable.
    if (
      serialVisit.pendingCorrection &&
      !release &&
      match?.[4] === 'metadata' &&
      match[3] === cataloguePlacements(backlog).chapters[6]?.id
    )
      serialVisit.pendingCorrection = false;
    catalogue =
      release === previousSerial.revision.revisionId
        ? previousSerial
        : serialVisit.mode === 'correction' && release === backlog.revision.revisionId
          ? backlog
          : storyCatalogue(serialSubject);
  }
  if (
    !catalogue ||
    ('chapters' in catalogue.series && (!readingEditions || storyCatalogue(catalogue.subject) !== catalogue))
  )
    return;
  const path = match?.[2];
  const occurrenceId = match?.[3];
  const operation = match?.[4];
  const query = new URL(request.url).searchParams;
  if (operation === 'partPath') {
    if (query.size !== 1 || !query.has('revisionId')) return { status: 400, code: 'invalid_query' };
    if (!occurrenceId || query.get('revisionId') !== catalogue.revision.revisionId)
      return { status: 404, code: 'not_found' };

    const { byId } = cataloguePlacements(catalogue);
    const parts: { occurrenceId: string; parentId: string | null; title: string }[] = [];
    let id: string | null = occurrenceId;
    while (id !== null) {
      const placement: Placement | undefined = byId.get(id);
      if (!placement) return { status: 404, code: 'not_found' };
      if (placement.kind !== 'part' || parts.length >= 16 || parts.some((part) => part.occurrenceId === id))
        return { status: 200, ...publication(catalogue), state: 'unavailable' };
      parts.push({ occurrenceId: placement.id, parentId: placement.parent, title: placement.title });
      id = placement.parent;
    }
    return { status: 200, ...publication(catalogue), state: 'available', parts: parts.reverse() };
  }
  if (
    query.get('kind') !== 'publication' ||
    (catalogue.threadId ? query.has('targetDocumentId') : query.has('targetPostId')) ||
    ('chapters' in catalogue.series && query.has('language') && query.get('language') !== 'ja') ||
    (query.has('revisionId') && query.get('revisionId') !== catalogue.revision.revisionId)
  )
    return { status: 404, code: 'not_found' };

  if (!path)
    return {
      status: 200,
      ...revisionFor(catalogue, request),
      ...(catalogue.threadId === null &&
        !query.has('revisionId') &&
        query.get('includeEstimates') === '1' && {
          estimates: { chapterCount: catalogue.series.chaptersPerVolume },
        }),
    };
  const identity = publication(catalogue);
  const placed = cataloguePlacements(catalogue);

  if (path === '/children' || path === '/outline') {
    const parent = query.get('parentId');
    const cursor = query.get('cursor');
    const coordinate = cursor ? cursors.get(cursor) : undefined;
    const limit = Number(query.get('limit') ?? 20);
    if (
      (parent && placed.byId.get(parent)?.kind !== 'part') ||
      (cursor && (!coordinate || coordinate.catalogue !== catalogue || coordinate.parent !== parent)) ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 20
    )
      return { status: 400, code: 'invalid_page' };
    const branch = placed.byParent.get(parent) ?? [];
    const around = query.get('around');
    const anchor = around ? placed.byId.get(around) : undefined;
    if (around && (!anchor || anchor.parent !== parent || cursor)) return { status: 404, code: 'not_found' };
    const last = query.get('outlineWindow') === 'last';
    if (last && (around || cursor)) return { status: 400, code: 'invalid_page' };
    const start = last
      ? Math.floor(Math.max(0, branch.length - 1) / limit) * limit
      : anchor
        ? Math.floor(anchor.ordinal / limit) * limit
        : (coordinate?.start ?? 0);
    return {
      status: 200,
      ...identity,
      items: await Promise.all(
        branch.slice(start, start + limit).map((placement) => occurrence(catalogue, placement, request)),
      ),
      ...(query.get('outlineWindow') && start > 0
        ? { previousCursor: start <= limit ? null : nextCursor(catalogue, parent, start - limit) }
        : {}),
      nextCursor: start + limit < branch.length ? nextCursor(catalogue, parent, start + limit) : null,
    };
  }

  const placement = occurrenceId ? placed.byId.get(occurrenceId) : undefined;
  if (!placement) return { status: 404, code: 'not_found' };
  if (operation === 'navigation') {
    const previous = query.get('direction') === 'previous';
    const key = occurrenceId + '/' + query.get('direction');
    const limit = Number(query.get('limit') ?? 1);
    const cursor = query.get('cursor');
    const coordinate = cursor ? cursors.get(cursor) : undefined;
    if (
      (cursor && (!coordinate || coordinate.catalogue !== catalogue || coordinate.parent !== key)) ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 20
    )
      return { status: 400, code: 'invalid_page' };
    // This visit lets the current page load once, then expires its cursor during the detour.
    if (catalogue === prequel && serialVisit?.mode === 'expired' && cursor) cursors.delete(cursor);
    const start = coordinate?.start ?? 0;
    const chapters: ChapterPlacement[] = [];
    if (placement.kind === 'chapter') {
      const step = previous ? -1 : 1;
      for (let i = placement.sequence + step * (start + 1); chapters.length <= limit; i += step) {
        const adjacent = placed.chapters[i];
        if (!adjacent) break;
        chapters.push(adjacent);
      }
    }
    const items = await Promise.all(
      chapters.slice(0, limit).map(async (adjacent) => {
        if (
          (catalogue === extendedSerial && serialVisit?.mode === 'withdrawn' && adjacent.chapter === 5) ||
          ((catalogue === backlog || catalogue === corrected || catalogue === prequel) && adjacent.chapter === 8)
        )
          return {
            kind: 'chapter',
            availability: 'unavailable',
            occurrenceId: adjacent.id,
            parentId: adjacent.parent,
            position: adjacent.ordinal,
          };
        return occurrence(catalogue, adjacent, request);
      }),
    );
    return {
      status: 200,
      ...identity,
      items,
      ...(previous && !cursor && placement.kind === 'chapter' ? { originChapter: placement.sequence + 1 } : {}),
      nextCursor: chapters.length > limit ? nextCursor(catalogue, key, start + limit) : null,
    };
  }

  const row = await occurrence(catalogue, placement, request);
  if (operation === 'metadata') return { status: 200, ...identity, occurrence: row };
  if (operation === 'languages') {
    const items =
      row.kind === 'chapter' && row.availability === 'available' && row.selectedLanguage
        ? [{ language: row.selectedLanguage, title: row.title, target: row.target, isDefault: true }]
        : [];
    return { status: 200, ...identity, occurrenceId, items, nextCursor: null };
  }
  if (placement.kind !== 'chapter') return { status: 404, code: 'not_found' };
  const body = await chapterBody(catalogue, placement.chapter);
  if (
    (query.has('targetDocumentId') && query.get('targetDocumentId') !== body.target.postId) ||
    (query.has('targetPostId') && query.get('targetPostId') !== body.target.postId) ||
    (query.has('targetRevisionId') && query.get('targetRevisionId') !== body.target.revisionId) ||
    (query.has('targetSha256') && query.get('targetSha256') !== body.target.sha256)
  )
    return { status: 404, code: 'not_found' };
  return {
    status: 200,
    ...identity,
    occurrence: row,
    document: body.document,
    ...(operation === 'body' ? { selectedLanguage: 'chapters' in catalogue.series ? 'ja' : null } : {}),
  };
};

export const chamberEdition = catalogueBySubject.get(chamberId)!.revision;

/** Hydrate only an explicitly linked Chapter Subject, after any search filters and pagination. */
export async function chamberChapterHref(id: string, locale: string) {
  const position = redChamberHostedPosition(id);
  if (position === undefined) return;
  const language = isLocale(locale) ? locale : 'en';
  const reading = await savedStoryChapter(
    chamberId,
    position,
    new Request('https://rezics.invalid/', {
      headers: { 'accept-language': language },
    }),
  );
  if (!reading) return;
  const { publication, metadata } = reading;
  return hostedBookHref(publication.catalogueId, language, {
    view: 'chapter',
    release: publication.revisionId,
    occurrence: metadata.occurrenceId,
    ...bodySearch(metadata.target),
    ...(metadata.bodyLanguage ? { bodyLanguage: metadata.bodyLanguage } : {}),
  });
}

/** Resolve the actual paragraph in the generated edition, including illustrated Markdown chapters. */
export async function chamberParagraph(number: number, index: number) {
  const catalogue = catalogueBySubject.get(chamberId)!;
  const placement = cataloguePlacements(catalogue).chapters[number - 1]!;
  const { target, document } = await chapterBody(catalogue, number);
  const snapshot = parseHostedBookDocument(Uint8Array.fromBase64(document.canonicalBytes));
  const blockId = snapshot?.doc.content?.[index]?.attrs?.id;
  if (typeof blockId !== 'string') throw new Error('Missing classic reading sample paragraph');
  return {
    catalogueId: chamberEdition.catalogueId,
    publicationRevisionId: chamberEdition.revisionId,
    occurrenceId: placement.id,
    targetPostId: target.postId,
    targetRevisionId: target.revisionId,
    targetSha256: target.sha256,
    documentPosition: { blockId, offset: 0 as const },
  };
}

export const stressCheckpointReader = catalogueStressId(36_001);
export const stressCheckpointChapter = 2;
let checkpointFixture: object | undefined;

export function prepareStressCheckpoint() {
  const fixture = {};
  checkpointFixture = fixture;
  return () => {
    if (checkpointFixture === fixture) checkpointFixture = undefined;
  };
}

export async function readStressCheckpoint(request: Request) {
  if (request.headers.get('authorization') !== 'Bearer recorded-story-token') return;
  const subjectId = new URL(request.url).searchParams.get('subjectId');
  if (subjectId === chamberId) {
    if (storyAccountId() !== accounts.accounts[0]!.id) return;
  } else if (subjectId !== novelCatalogueStress.id || !checkpointFixture) return;
  const catalogue = catalogueBySubject.get(subjectId)!;
  const chapter = cataloguePlacements(catalogue).chapters[stressCheckpointChapter - 1]!;
  const metadata = await occurrence(catalogue, chapter, request);
  if (metadata.kind !== 'chapter' || metadata.availability !== 'available' || !('postId' in metadata.target)) return;

  return {
    status: 200,
    // The recording format reserves a top-level address for request matching.
    __responseBody: {
      state: 'saved',
      subjectId,
      revision: '1',
      address: {
        catalogueId: catalogue.revision.catalogueId,
        publicationRevisionId: catalogue.revision.revisionId,
        occurrenceId: metadata.occurrenceId,
        targetPostId: metadata.target.postId,
        targetRevisionId: metadata.target.revisionId,
        targetSha256: metadata.target.sha256,
        documentPosition:
          subjectId === novelCatalogueStress.id ? { blockId: `${metadata.target.revisionId}-4`, offset: 0 } : null,
      },
      metadata,
    },
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/media/presentations',
    story: async ({ request }) => {
      const { ids } = (await request.json()) as { ids?: string[] };
      if (ids?.length !== 1 || ids[0] !== illustration.media) return;
      return {
        status: 200,
        images: [
          {
            id: illustration.media,
            containerId: threadId('classic'),
            digest: 'f3de8cf905ef35a9023bcef5061a41879d765c0c66ae6bdb5bcab20e63016f5e',
            width: illustration.width,
            height: illustration.height,
            variants: [
              { format: 'webp', width: 320, height: 448 },
              { format: 'webp', width: 640, height: 896 },
            ],
            placeholder: null,
            focalPoint: null,
            credit: { ...illustration.credit, license: 'PDM-1.0' },
          },
        ],
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      if (!tideVisit) return;
      const input: unknown = await request.json();
      if (!isRecord(input) || input.representation || input.cursor || input.text !== 'Tide') return;
      const type = isRecord(input.filter) && input.filter.type;
      if (!isRecord(type) || !Array.isArray(type.in) || type.in.length !== 1 || type.in[0] !== 'schema:BookSeries')
        return;
      const locale = languageList(input.languages)[0];
      return {
        status: 200,
        subjects: tideSeries.map(({ id, type, labels, descriptions }) => ({
          id,
          type,
          labels,
          descriptions,
          summary: bookSummary(id, locale),
        })),
        next: null,
        as_of: '2026-12-01T00:00:00.000Z',
      };
    },
  },
  {
    method: 'GET',
    path: '/v1/subjects/previews',
    story: ({ request }) => {
      const original = new URL(request.url).searchParams.get('ids');
      if (!original || publicationChoices?.subject !== original) return;
      const summary = bookSummary(original, language(request));
      return { status: 200, previews: [{ original, summary, artwork: [] }] };
    },
  },
  { method: 'GET', path: /^\/v1\/subjects\/([^/]+)\/hostedCatalogues$/, story: discovery },
  {
    method: 'GET',
    path: /^\/v1\/hostedCatalogues\/([^/]+)(\/children|\/outline|\/occurrences\/([^/]+)(?:\/(metadata|navigation|body|languages|partPath))?)?$/,
    story: readPublication,
  },
];
