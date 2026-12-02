import { normalizeDocument, serializeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import {
  sameExact,
  type StudioPort,
  type StudioResult,
  type StudioRevision,
  type StudioSelection,
} from '../../../studio/contract';
import {
  choiceMarkerBlock,
  type NarrataChoice,
  type NarrataChoiceBinding,
  type NarrataChoiceCommand,
  type NarrataChoiceContext,
  type NarrataChoiceOption,
} from '../../../studio/narrata-choice';
import type { StudioWorkspaceProps } from '../../../studio/workspace';

export type StormLedgerLanguage = 'en' | 'zh-Hans';
type Bilingual = Readonly<Record<StormLedgerLanguage, string>>;
const both = (en: string, zh: string): Bilingual => ({ en, 'zh-Hans': zh });

export const stormLedgerTitle = both('Harbor Lights · The Storm Ledger', '港灯 · 风暴手记');
export const stormLedgerDistricts = [
  both('Old Quay', '旧码头'),
  both('Signal Hill', '信号山'),
  both('Tidal Flats', '潮滩'),
  both('Dry Docks', '干船坞'),
  both('Archive Row', '档案街'),
  both('Lantern Market', '灯笼市集'),
  both('Relay Islands', '接力群岛'),
  both('Beacon Crown', '灯塔之冠'),
] as const;
export const stormLedgerChapterCount = 1000;
export const chaptersPerSection = 25;
export const sectionsPerDistrict = 5;
export const chaptersPerDistrict = chaptersPerSection * sectionsPerDistrict;
const projectId = 'storm-ledger-demo';
const savedAt = '2026-12-02T09:00:00.000Z';
const ok = <T>(value: T): StudioResult<T> => ({ ok: true, value });
const unavailable = async (): Promise<StudioResult<never>> => ({
  ok: false,
  error: { kind: 'unavailable', message: 'This action is outside the Studio demo.' },
});
const stale: StudioResult<never> = {
  ok: false,
  error: { kind: 'stale', message: 'Reopen Choices to load the updated draft.' },
};
const uid = (prefix: string, number: number) => `${prefix}:${number.toString(16).padStart(32, '0')}`;

const opening: Readonly<Record<number, Bilingual>> = {
  1: both('The keeper’s offer at the foot of the bell tower', '钟楼下的守塔人'),
  6: both('The runner trapped under the flooded steps', '困在淹水台阶下的传令员'),
  7: both('The flooded stairs beneath the quay', '码头下淹水的台阶'),
  8: both('The pilot’s crossing through the inner channel', '领航员带你穿过内航道'),
  9: both('The listening post in the old boathouse', '旧船屋里的监听站'),
  11: both('The blue ledger from the missing runner', '失踪传令员留下的蓝皮手记'),
  12: both('The signal desk at high tide', '涨潮时的信号台'),
  13: both('The signal room above the quay at the hour the flood sirens fall silent', '洪水警报静止时的码头信号室'),
  21: both('The lights stay on until morning', '灯火亮到清晨'),
  22: both('The harbor is sold under a false dawn', '港口在虚假的黎明中被卖掉'),
  23: both('The levee breaks before the bells ring', '钟声未响，堤坝先破'),
};

export function stormLedgerChapter(chapter: number, language: StormLedgerLanguage): string {
  return opening[chapter]?.[language] ?? (language === 'en' ? `Survey checkpoint ${chapter}` : `勘测点 ${chapter}`);
}

const options = [
  both('Save the trapped runner', '救出受困的传令员'),
  both('Take the flooded stairs', '踏上被淹的台阶'),
  both('Cross with the pilot', '跟领航员过水'),
  both('Listen for the retired bell', '听辨旧钟的声音'),
  both('Climb into the signal room', '登上信号室'),
  both('Return to the tower landing', '回到钟楼平台'),
  both('Show the ledger to the lookout', '给瞭望员看账簿'),
  both('Take the ledger to the archive', '把账簿送去档案馆'),
  both('Sound the warning from the lower pier', '从下层栈桥发出警报'),
  both('Keep the ledger dry and retreat', '护住账簿并撤退'),
] as const;

type StoredOption = Omit<NarrataChoiceOption, 'id' | 'label'> & { id: string; labels: Bilingual };
type StoredChoice = Omit<NarrataChoice, 'options'> & { options: readonly StoredOption[] };
function destinationId(chapter: number) {
  const index = chapter - 1;
  const district = Math.floor(index / chaptersPerDistrict) + 1;
  const section = Math.floor((index % chaptersPerDistrict) / chaptersPerSection) + 1;
  return `storm-${district}-${section}-${(index % chaptersPerSection) + 1}`;
}

function targets(chapter: number) {
  const districtEnd = Math.ceil(chapter / chaptersPerDistrict) * chaptersPerDistrict;
  const districtStart = districtEnd - chaptersPerDistrict + 1;
  return [
    ...new Set([
      ...(chapter === 1 ? [6, 7, 8, 9, 13] : chapter === 6 ? [11, 13] : chapter === 9 ? [12, 13] : []),
      ...Array.from({ length: 10 }, (_, index) => chapter + index + 1).filter(
        (number) => number <= stormLedgerChapterCount,
      ),
      districtStart,
      districtEnd,
      Math.max(1, chapter - 1),
      501,
      stormLedgerChapterCount,
    ]),
  ].filter((number) => number !== chapter);
}

function seedChoices(chapter: number): StoredChoice[] {
  const destinations = targets(chapter);
  return [4, 3, 3].map((size, point) => ({
    id: uid('choice-point', chapter * 10 + point),
    markerId: `choice-marker-${point + 1}`,
    options: Array.from({ length: size }, (_, index) => {
      const position = [0, 4, 7][point]! + index;
      const stateVariable = ['runnerRescued', 'tideIsLow', 'pilotTrustsYou', 'heardTheOldSignal'][index % 4]!;
      return {
        id: uid('option', chapter * 100 + position),
        labels: options[position]!,
        destinationId: destinationId(destinations[position % destinations.length]!),
        ...(index === 1 ? { visibleIf: { kind: 'read', scope: 'shared', name: 'hasStormLedger' } } : {}),
        ...(index === 2 ? { enabledIf: { kind: 'read', scope: 'shared', name: 'tideIsLow' } } : {}),
        ...(index === 0
          ? { effects: [{ target: { scope: 'shared', name: stateVariable }, value: { kind: 'literal', value: true } }] }
          : {}),
      };
    }),
  }));
}

function chapterBody(chapter: number, language: StormLedgerLanguage, choices: readonly StoredChoice[]) {
  const prose = [
    chapter === 1
      ? both(
          'By the time you reach the old bell tower, water has swallowed the lower steps. The keeper hands you a clothbound storm ledger. Someone is still trapped beside the flood gate.',
          '当你抵达旧钟楼时，水已漫过底层台阶。守塔人递给你一本布面风暴账簿。还有人被困在水闸旁。',
        )
      : both(
          'The survey party marks a new route on the storm chart. It passes the flood line, where the last signal from the quay was recorded.',
          '勘测队在风暴图上标出一条新路线。它穿过洪水线，那里记着码头发出的最后一声信号。',
        ),
    both(
      'Another bell answers from farther inland. You weigh the keeper’s instructions against the ink spreading across the map.',
      '内陆传来另一声钟响。你看着地图上晕开的墨迹，重新权衡守塔人的嘱托。',
    ),
    both(
      'Above you, the watch lamps blink three times. The signal room is still open, but the water will reach the landing before the next bell.',
      '头顶的瞭望灯闪了三下。信号室还开着，但水会在下一次钟响前淹没平台。',
    ),
  ];
  const content = prose.flatMap((paragraph, index): DocumentNode[] => [
    {
      type: 'paragraph',
      attrs: { id: `passage-${index + 1}` },
      content: [{ type: 'text', text: paragraph[language] }],
    },
    choiceMarkerBlock(choices[index]!.markerId, choices[index]!.id, both('Interactive choice', '互动选择')[language])!,
  ]);
  return normalizeDocument({ version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content } });
}

async function bodyDigest(body: DocumentSnapshot) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serializeDocument(body)));
  return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, '0')).join('');
}

function localize(choice: StoredChoice, language: StormLedgerLanguage): NarrataChoice {
  return {
    id: choice.id,
    markerId: choice.markerId,
    options: choice.options.map(({ labels, ...option }) => ({ ...option, label: labels[language] })),
  };
}

/** The story owns only its local data; the view and native editing transaction are the installed Studio. */
export function createStormLedgerStudio() {
  const drafts = new Map<string, StudioSelection>();
  const histories = new Map<string, StudioRevision[]>();
  const authorRows = new Map<number, { revision: number; choices: StoredChoice[] }>();
  const authorReceipts = new Map<string, { request: string; revision: string; choice: NarrataChoice }>();
  const draftReceipts = new Map<string, { request: string; value: StudioSelection }>();
  let identity = 1_000_000;

  async function openChapter(
    chapter: number,
    language: StormLedgerLanguage,
    signal: AbortSignal,
  ): Promise<StudioWorkspaceProps> {
    const postId = `storm-ledger-${chapter}-${language}`;
    const chapterOccurrenceId = destinationId(chapter);
    const author = authorRows.get(chapter) ?? { revision: 1, choices: seedChoices(chapter) };
    authorRows.set(chapter, author);
    const current = drafts.get(postId);
    const body = current?.revision.body ?? chapterBody(chapter, language, seedChoices(chapter));
    const selected: StudioSelection = current ?? {
      revision: {
        exact: { postId, revisionId: `${postId}-initial`, sha256: await bodyDigest(body) },
        title: stormLedgerChapter(chapter, language),
        body,
        mediaIds: [],
        savedAt,
      },
      visibility: 'draft',
      permissions: { edit: true, publish: false },
    };
    if (!drafts.has(postId)) {
      drafts.set(postId, selected);
      histories.set(postId, [selected.revision]);
    }
    function isCurrent(context: NarrataChoiceContext) {
      const draft = drafts.get(postId);
      return (
        !signal.aborted &&
        context.projectId === projectId &&
        context.chapterOccurrenceId === chapterOccurrenceId &&
        context.language === language &&
        draft &&
        sameExact(context.document, draft.revision.exact)
      );
    }
    const destinations = targets(chapter).map((number) => ({
      id: destinationId(number),
      label: stormLedgerChapter(number, language),
    }));
    const narrataChoices: NarrataChoiceBinding = {
      chapterOccurrenceId,
      language,
      port: {
        async load(context, request) {
          if (request.aborted || !isCurrent(context)) return stale;
          return ok({
            revision: String(author.revision),
            destinations,
            choices: author.choices.map((choice) => localize(choice, language)),
          });
        },
        async save(command: NarrataChoiceCommand, request) {
          if (request.aborted || !isCurrent(command.context)) return stale;
          const requestKey = JSON.stringify(command);
          const receipt = authorReceipts.get(command.commandId);
          if (receipt) return receipt.request === requestKey ? ok(receipt) : stale;
          if (command.expectedAuthorRevision !== String(author.revision)) return stale;
          const previous = author.choices.find((choice) => choice.id === command.choicePointId);
          if (
            (command.choicePointId && previous?.markerId !== command.markerId) ||
            (!previous && author.choices.some((choice) => choice.markerId === command.markerId)) ||
            command.options.some(
              (option) => !destinations.some((destination) => destination.id === option.destinationId),
            )
          )
            return stale;
          const choice: StoredChoice = {
            id: previous?.id ?? uid('choice-point', identity++),
            markerId: command.markerId,
            options: command.options.map(({ label, ...option }) => {
              const retained = previous?.options.find((item) => item.id === option.id);
              return {
                ...option,
                id: retained?.id ?? uid('option', identity++),
                labels: { ...(retained?.labels ?? both(label, label)), [language]: label },
              };
            }),
          };
          author.choices = previous
            ? author.choices.map((item) => (item === previous ? choice : item))
            : [...author.choices, choice];
          const result = {
            request: requestKey,
            revision: String(++author.revision),
            choice: localize(choice, language),
          };
          authorReceipts.set(command.commandId, result);
          return ok(result);
        },
      },
    };
    const port: StudioPort = {
      isCurrent: () => !signal.aborted,
      documents: async () => ok({ items: [], nextCursor: null }),
      open: async (input) => (input.postId === postId && !signal.aborted ? ok(drafts.get(postId)!) : stale),
      createDraft: unavailable,
      async saveDraft(command, request) {
        if (request.aborted || signal.aborted || command.projectId !== projectId || command.postId !== postId)
          return stale;
        const requestKey = JSON.stringify(command);
        const receipt = draftReceipts.get(command.idempotencyKey);
        if (receipt) return receipt.request === requestKey ? ok(receipt.value) : stale;
        const sha256 = await bodyDigest(command.body);
        const draft = drafts.get(postId);
        if (request.aborted || signal.aborted || draft?.revision.exact.revisionId !== command.expectedRevisionId)
          return stale;
        const revision: StudioRevision = {
          exact: { postId, revisionId: `${postId}-${identity++}`, sha256 },
          title: command.title,
          body: command.body,
          mediaIds: command.mediaIds,
          savedAt,
        };
        const value = { ...draft, revision };
        drafts.set(postId, value);
        histories.get(postId)!.unshift(revision);
        draftReceipts.set(command.idempotencyKey, { request: requestKey, value });
        return ok(value);
      },
      versions: async ({ cursor }) => {
        const history = histories.get(postId)!;
        const start = cursor ? history.findIndex((revision) => revision.exact.revisionId === cursor) + 1 : 0;
        if (cursor && !start) return stale;
        const items = history.slice(start, start + 20).map(({ exact, savedAt }) => ({ exact, savedAt }));
        return ok({ items, nextCursor: start + items.length < history.length ? items.at(-1)!.exact.revisionId : null });
      },
      revision: async ({ document }) => {
        const revision = histories.get(postId)!.find((item) => sameExact(item.exact, document));
        return revision ? ok(revision) : stale;
      },
      reviewPublication: unavailable,
      publish: unavailable,
      publications: unavailable,
    };
    return {
      input: {
        visitKey: postId,
        projectId,
        title: stormLedgerTitle[language],
        profile: { kind: 'book', structure: null },
        initialSelection: drafts.get(postId)!,
        documents: { items: [], nextCursor: null },
        publications: { items: [], nextCursor: null },
        canCreateDraft: false,
        canPublish: false,
      },
      port,
      narrataChoices,
      presentation: { editor: () => ({ lang: language }) },
    };
  }

  return { openChapter };
}
