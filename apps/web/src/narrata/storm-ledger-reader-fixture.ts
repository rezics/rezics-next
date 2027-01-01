import { fromPlainText, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import {
  advance,
  compileChapter,
  choiceBlock,
  firstOnPage,
  saveLimits,
  start,
  type ChoiceOption,
  type SaveReceipt,
  type Head,
  reviseStory,
  type Visit,
} from '@rezics/narrata';
import { hostedBookAddressHref } from '../books/reader/address';
import {
  createIllustrativeBookBody,
  illustrativeBookIds as ids,
  illustrativePublication as publication,
} from '../books/reader/illustrative-source';
import {
  sameSelection,
  type BookSelection,
  type BookChapterAddress,
  type BookContentsAddress,
  type HostedBookSource,
  type BookNavigation,
} from '../books/reader/source';
import type { Locale } from '../paraglide/runtime';
import { ReaderFailure, type GamebookSource } from './contract';

type NarrataLanguage = 'zh-Hans' | 'en';
const scenes = {
  signal: {
    title: { en: 'The signal desk at high tide', 'zh-Hans': '涨潮时的信号台' },
    body: {
      en: 'The harbor has gone dark. One lantern still burns inside the signal room, beside two charts that disagree about the eastern channel.',
      'zh-Hans': '港口陷入黑暗。信号室里只剩一盏灯，灯旁两张海图对东航道的标记并不一致。',
    },
  },
  ledger: {
    title: { en: 'The storm ledger', 'zh-Hans': '风暴日志' },
    body: {
      en: 'The tidekeeper wrote the correction in the margin. The lower bell leads to the deep channel, but only while the breakers hide the outer buoy.',
      'zh-Hans': '潮汐记录员在页边写下了订正。浪花遮住外侧浮标时，低音钟会指引船只进入深水航道。',
    },
  },
  rail: {
    title: { en: 'The flooded rail switch', 'zh-Hans': '被淹没的铁轨道岔' },
    body: {
      en: 'The rescue wagon can still reach the quay. Its brake line is submerged, and the lantern crew needs your signal to change direction.',
      'zh-Hans': '救援车仍能开到码头，但制动管已经没入水中。提灯的船员在等你的信号，好让救援车掉头。',
    },
  },
  rescued: {
    title: { en: 'The harbor answered', 'zh-Hans': '港口回应了信号' },
    body: {
      en: 'Three boat horns answer together. The fleet reaches the channel as the last lantern disappears behind the rain.',
      'zh-Hans': '三艘船同时鸣笛回应。最后一盏灯消失在雨幕后方时，船队驶进了深水航道。',
    },
  },
  closed: {
    title: { en: 'The closed causeway', 'zh-Hans': '封闭的堤道' },
    body: {
      en: 'The quay is evacuated, but the fleet remains outside the harbor. At dawn, a fresh watch takes over.',
      'zh-Hans': '码头已经疏散，但船队仍留在港外。破晓时，新一班值守人员接替了你。',
    },
  },
};
type Scene = keyof typeof scenes;
type Localized = Readonly<Record<NarrataLanguage, string>>;
const labels: Record<string, Localized> = {
  book: { en: 'Harbor Lights · The Storm Ledger', 'zh-Hans': '港湾灯火 · 风暴日志' },
  ledgers: { en: 'Read the storm ledger', 'zh-Hans': '阅读风暴日志' },
  rails: { en: 'Inspect the flooded rail switch', 'zh-Hans': '检查被淹没的道岔' },
  relay: { en: 'Relay the corrected course', 'zh-Hans': '发出订正后的航向' },
  return: { en: 'Return to the signal desk', 'zh-Hans': '返回信号台' },
  close: { en: 'Close the causeway for the night', 'zh-Hans': '封闭堤道至天亮' },
  correction: { en: 'The correct channel is recorded in the storm ledger.', 'zh-Hans': '正确的航道记录在风暴日志里。' },
};
const story = Object.keys(scenes) as Scene[];
const id = (i: number) => '0192f3a0-6c1e-7b2a-9d4e-' + (5000 + i).toString(16).padStart(12, '0');
const occurrence = (scene: Scene) => id(story.indexOf(scene));
const token = (n: number) => n.toString(16).padStart(32, '0');

function manuscript(scene: Scene, language: NarrataLanguage): DocumentSnapshot {
  const local = (en: string, zh: string) => (language === 'en' ? en : zh);
  const text = (value: string) => fromPlainText(value, 'blocks').doc.content![0]!;
  const option = (
    index: number,
    label: string,
    outcome: ChoiceOption['outcome'],
    fields: Partial<ChoiceOption> = {},
  ): ChoiceOption => ({ id: 'option:' + token(index), label, outcome, ...fields });
  const point = (index: number, options: ChoiceOption[], max = 1) =>
    choiceBlock(
      'marker-' + index,
      { choicePointId: 'choice-point:' + token(index), options, max },
      local('Choose a course.', '选择一条航线。'),
    );
  const jump = (scene: Scene) => ({ kind: 'goto', occurrenceId: occurrence(scene) }) as const;
  const blocks: DocumentNode[] = [text(scenes[scene].body[language])];
  if (scene === 'signal')
    blocks.push(
      point(1, [
        option(1, labels.ledgers![language], { kind: 'call', occurrenceId: occurrence('ledger') }),
        option(2, labels.rails![language], jump('rail')),
        option(3, labels.relay![language], jump('rescued'), {
          enabledIf: [{ key: 'course', op: 'eq', value: 1 }],
          disabledReason: labels.correction![language],
        }),
      ]),
      text(local('The beacon is ready. Beyond the jetty a horn sounds twice.', '信标已经就绪，防波堤外传来两声汽笛。')),
      point(2, [
        option(4, labels.relay![language], jump('rescued'), {
          enabledIf: [{ key: 'course', op: 'eq', value: 1 }],
          disabledReason: labels.correction![language],
        }),
        option(5, labels.rails![language], jump('rail')),
        option(6, labels.close![language], jump('closed')),
      ]),
    );
  if (scene === 'ledger')
    blocks.push(
      point(3, [
        option(
          7,
          labels.return![language],
          { kind: 'return' },
          {
            effects: [{ key: 'course', op: 'set', value: 1 }],
            reply: local('You mark the deep channel in blue pencil.', '你用蓝铅笔标出了深水航道。'),
          },
        ),
      ]),
    );
  if (scene === 'rail')
    blocks.push(
      point(
        4,
        [
          option(
            8,
            local('Light the quay lamps', '点亮码头的灯'),
            { kind: 'continue' },
            { effects: [{ key: 'lamps', op: 'set', value: 1 }] },
          ),
          option(
            9,
            local('Warn the ferryman', '通知渡船船夫'),
            { kind: 'continue' },
            { effects: [{ key: 'warned', op: 'set', value: 1 }] },
          ),
        ],
        2,
      ),
      text(local('The signalman waits on the other side of the track.', '信号员在铁轨对面等候。')),
      point(5, [
        option(10, labels.close![language], jump('closed')),
        option(11, labels.return![language], jump('signal')),
        option(12, local('Guide the boats by lamplight', '用灯光为船队引路'), jump('rescued'), {
          visibleIf: [
            { key: 'lamps', op: 'eq', value: 1 },
            { key: 'warned', op: 'eq', value: 1 },
          ],
        }),
      ]),
    );
  return { version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content: blocks } };
}

export type Interruption =
  | 'conflict'
  | 'uncertain'
  | 'withdrawn'
  | 'withdrawn-detour'
  | 'long-history'
  | 'late-choice'
  | 'late-reply'
  | 'changing-preview';
export type PrepareChapter = (
  scene: Scene,
  language: NarrataLanguage,
  original: DocumentSnapshot,
  occurrenceId: typeof occurrence,
) => DocumentSnapshot;

export async function openStormLedger(locale: Locale, interruption?: Interruption, prepare?: PrepareChapter) {
  return openIllustratedStory(
    locale,
    (language) =>
      story.map((scene, index) => {
        const original = manuscript(scene, language);
        const document = prepare ? prepare(scene, language, original, occurrence) : original;
        return { occurrenceId: occurrence(scene), source: index, title: scenes[scene].title[language], document };
      }),
    interruption,
  );
}

type Leaf = { occurrenceId: string; source: number; title: string; document: DocumentSnapshot };
export async function openIllustratedStory(
  locale: Locale,
  leaves: (language: NarrataLanguage) => Leaf[],
  interruption?: Interruption,
) {
  const initial: NarrataLanguage = locale.startsWith('zh-') ? 'zh-Hans' : 'en';
  async function chapters(language: NarrataLanguage) {
    return Promise.all(
      leaves(language).map(async ({ occurrenceId, document, source, title }) => {
        const { exact } = await createIllustrativeBookBody(
          document,
          id(source + 100),
          id(source + (language === 'en' ? 200 : 300)),
        );
        const address: BookChapterAddress = {
          kind: 'chapter',
          publication,
          selection: { occurrenceId, body: exact, bodyLanguage: language },
        };
        return {
          occurrenceId,
          address,
          title,
          document,
          language,
          href: hostedBookAddressHref(address, locale),
        };
      }),
    );
  }
  const translations = { en: await chapters('en'), 'zh-Hans': await chapters('zh-Hans') };
  const languageOf = (preferred?: string | null) =>
    preferred === 'zh-Hans' || preferred === 'en' ? preferred : initial;
  let cursor = 0;
  let revision = 0;
  const visits: Visit[] = [];
  if (interruption === 'withdrawn' || interruption === 'withdrawn-detour') {
    let current = start(translations[initial][0]!.occurrenceId);
    for (const option of [1, 7, 4]) {
      const row = translations[initial].find((row) => row.occurrenceId === current.position.occurrenceId)!;
      current = advance(compileChapter(row.document), current, cursor, ['option:' + token(option)]);
      cursor = visits.push(current);
    }
    revision = cursor;
    // A previously readable chapter has since lost its native source in both languages.
    const withdrawn = occurrence(interruption === 'withdrawn' ? 'rescued' : 'ledger');
    for (const language of ['en', 'zh-Hans'] as const)
      translations[language] = translations[language].filter((row) => row.occurrenceId !== withdrawn);
  }
  if (interruption === 'long-history') {
    // One ledger detour before many revisits to the rail route from the opening.
    const first = translations[initial][0]!;
    const opening = start(first.occurrenceId);
    const chapter = compileChapter(first.document);
    for (let index = 0; index < 37; index++)
      cursor = visits.push(advance(chapter, opening, 0, ['option:' + token(index ? 2 : 1)]));
    revision = cursor * 2 - 1;
  }
  let head: Head = {
    count: visits.length,
    cursor,
    ...(cursor && interruption !== 'long-history' && { endings: [cursor] }),
  };
  const receipts = new Map<string, SaveReceipt>();
  let attempts = 0;
  const source: GamebookSource = {
    async chapter(occurrenceId, preference) {
      if (interruption === 'late-choice' && occurrenceId === occurrence('ledger')) {
        attempts++;
        if (attempts === 1) throw new ReaderFailure('unavailable');
        if (attempts === 2) throw new ReaderFailure('denied');
      }
      const row = translations[languageOf(preference?.language)].find((row) => row.occurrenceId === occurrenceId);
      if (!row) throw new ReaderFailure('denied');
      return row;
    },
    async program(id, preference) {
      if (interruption === 'changing-preview' && id === occurrence('ledger')) {
        attempts++;
        if (attempts === 1) throw new ReaderFailure('unavailable');
        if (attempts > 2) throw new ReaderFailure('denied');
      }
      if (interruption === 'late-reply' && id === occurrence('ledger')) {
        interruption = undefined;
        throw new ReaderFailure('unavailable');
      }
      const { occurrenceId, language, title, href, document } = await source.chapter(id, preference);
      return { occurrenceId, language, title, href, choices: compileChapter(document).choices };
    },
    async languages() {
      return { items: ['en', 'zh-Hans'], nextCursor: null };
    },
    async status() {
      return { generation: 0, revision, writable: true };
    },
    async read(step = head.cursor) {
      const first = firstOnPage(step);
      return {
        ...head,
        generation: 0,
        revision,
        writable: true,
        lastRelease: revision ? ids.release : null,
        first,
        visits: first ? visits.slice(first - 1, first - 1 + saveLimits.page) : [],
      };
    },
    async save({ key, input }) {
      const duplicate = receipts.get(key);
      if (duplicate) {
        if (duplicate.revision !== revision) throw new ReaderFailure('conflict', true);
        return source.read();
      }
      if (interruption === 'conflict') {
        interruption = undefined;
        revision++;
        throw new ReaderFailure('conflict');
      }
      if (input.expectedRevision !== revision) throw new ReaderFailure('conflict');
      const next = reviseStory(head, input);
      head = next.head;
      visits.push(...next.appended);
      const receipt = { revision: ++revision, generation: 0 };
      receipts.set(key, receipt);
      if (interruption === 'uncertain') {
        interruption = undefined;
        throw new ReaderFailure('uncertain');
      }
      return source.read();
    },
  };
  const scope = {
    catalogueId: ids.catalogue,
    release: ids.release,
    gamebookEntryId: translations[initial][0]!.occurrenceId,
    locale,
  };
  const contents: BookContentsAddress = {
    kind: 'contents',
    publication,
    selection: null,
    parentOccurrenceId: null,
    cursor: null,
  };
  const current = { state: 'current' } as const;
  const base = {
    publicationTitle: labels.book![initial],
    ancestors: [],
    currentStructureRevisionId: ids.structure,
    currentReleaseRevisionId: ids.release,
  };
  const book: HostedBookSource = {
    getSnapshot: () => current,
    subscribe: () => () => {},
    async read({ address }) {
      const rows = translations[languageOf(address.selection?.bodyLanguage)];
      if (address.kind === 'contents') {
        const selected = rows.find((row) => row.occurrenceId === address.selection?.occurrenceId);
        return {
          state: 'ready',
          page: {
            ...base,
            kind: 'contents',
            address,
            title: base.publicationTitle,
            rows: rows.map((row) => ({
              occurrenceId: row.occurrenceId,
              parentOccurrenceId: null,
              kind: 'chapter',
              title: row.title,
              chapter: row.address,
            })),
            continuation: { state: 'end' },
            selected: selected ? { state: 'here', chapter: selected.address, contents: address } : null,
          },
        };
      }
      const index = rows.findIndex((row) => row.occurrenceId === address.selection.occurrenceId);
      const chapter = rows[index];
      if (!chapter) return { state: 'not-found' };
      const next = (i: number): BookNavigation =>
        rows[i] ? { state: 'available', title: rows[i].title, address: rows[i].address } : { state: 'end' };
      return {
        state: 'ready',
        page: {
          ...base,
          kind: 'chapter',
          address,
          title: chapter.title,
          language: chapter.language,
          direction: 'auto',
          body: { document: chapter.document },
          contents: { ...contents, selection: address.selection },
          previous: next(index - 1),
          next: next(index + 1),
        },
      };
    },
  };
  const chapterTitle = (selection: BookSelection) =>
    translations[languageOf(selection.bodyLanguage)].find((row) => sameSelection(row.address.selection, selection))
      ?.title;
  return { scope, source, book, contents, chapterTitle, origin: translations[initial][0]!.address };
}
