import type { DenseMapGroup } from './dense-map-canvas';
import { layoutNarrataMap } from './map-layout';
import type { NarrataMapChoice, NarrataMapEdge, NarrataMapNode } from './map-model';

type Localized = readonly [en: string, zhHant: string];
export type HarborLightsLocale = 'en' | 'zh-Hant';
export type HarborLightsScope =
  | { kind: 'work' }
  | { kind: 'every' }
  | { kind: 'revealed' }
  | { kind: 'group'; group: number }
  | { kind: 'section'; group: number; section: number };

export const localizedStormText = (value: Localized, locale: HarborLightsLocale) => value[locale === 'zh-Hant' ? 1 : 0];

export const harborLightsBook = {
  title: ['Harbor Lights · The Storm Ledger', '港燈・風暴手記'],
  premise: [
    'At low tide, the keeper gives you a ledger that records tomorrow’s flood. Follow its warnings from the quay to the last beacon before the city votes to open the seawall.',
    '退潮時，守塔人交給你一本記錄明日洪水的手記。沿著警訊從碼頭走到最後一座燈塔，趕在全城表決開啟海堤之前。',
  ],
  route: [
    'This save followed the missing runner, doubled back at the signal room, and reached The lights stay on until morning.',
    '這份存檔跟著失蹤的信差，在信號室折返，最後抵達「燈火亮到天明」。',
  ],
} satisfies Record<string, Localized>;

type District = readonly [title: Localized, ...sections: Localized[]];
const districts: readonly District[] = [
  [
    ['Old Quay', '舊碼頭'],
    ['The First Warning', '第一道警訊'],
    ['Beneath the Floodgate', '水閘之下'],
    ['The Missing Ferry', '失蹤的渡船'],
    ['The Blue Ledger', '藍皮手記'],
    ['The Last Crossing', '最後一班船'],
  ],
  [
    ['Signal Hill', '信號山'],
    ['The Telegraph Office', '電報局'],
    ['The Wires in the Rain', '雨中的電線'],
    ['Three False Alarms', '三道假警報'],
    ['The Windowless Tower', '無窗的塔'],
    ['A Signal in Return', '回傳信號'],
  ],
  [
    ['Tidal Flats', '潮間灘'],
    ['A Sunken Road', '沉沒的路'],
    ['Water over the Stones', '石階上的水'],
    ['The Last Marker', '最後一面浮標'],
    ['The Breach in the Mud', '泥中的缺口'],
    ['When the Tide Turns', '潮水轉向時'],
  ],
  [
    ['Dry Docks', '乾船塢'],
    ['The Ships on Blocks', '架上的船'],
    ['In the Pump Room', '在抽水室'],
    ['The Dry Canal', '乾涸的運河'],
    ['The Broken Lock', '破損的船閘'],
    ['Launch at Midnight', '午夜下水'],
  ],
  [
    ['Archive Row', '檔案街'],
    ['The Map Cabinet', '地圖櫃'],
    ['The Erased District', '被抹去的街區'],
    ['The Hearing', '聽證會'],
    ['The Original Order', '最初的命令'],
    ['A Copy for the Public', '交給市民的一份'],
  ],
  [
    ['Lantern Market', '燈市'],
    ['The Vendors Wake', '商販醒來'],
    ['The Price of Copper', '銅的價格'],
    ['The Night Watch', '夜巡'],
    ['A Crowd on the Bridge', '橋上的人群'],
    ['The Square Begins to Glow', '廣場開始亮起'],
  ],
  [
    ['Relay Islands', '接力群島'],
    ['The Rope Ferry', '繩渡'],
    ['Between the Lights', '兩盞燈之間'],
    ['The Empty Relay', '空蕩的中繼站'],
    ['Storm Across the Channel', '跨越海峽的風暴'],
    ['The Reply from Shore', '岸上的回聲'],
  ],
  [
    ['Beacon Crown', '燈塔高地'],
    ['The Climb Above the City', '高城之上的攀登'],
    ['The Lantern Lens', '燈室透鏡'],
    ['The Vote at the Seawall', '海堤上的表決'],
    ['The Last Transmission', '最後一道電報'],
    ['The Sea at Sunrise', '日出時的海面'],
  ],
];

const scenes: readonly Localized[] = [
  ['The door has been left ajar', '半掩的門'],
  ['A witness wants to bargain', '想談條件的目擊者'],
  ['The first account contradicts the ledger', '第一份證詞與手記不符'],
  ['The lantern goes out twice', '燈熄了兩次'],
  ['A sound from the service stairs', '工作梯傳來的聲音'],
  ['A runner cuts across the courtyard', '信差穿過庭院'],
  ['The long way under the bridge', '橋下的迂迴路'],
  ['The shallow path on the west side', '西邊的淺路'],
  ['Someone has changed the markings', '有人改過記號'],
  ['A line of footprints heads inland', '一行腳印通往內陸'],
  ['The signal reaches the wrong tower', '信號被另一座塔收到了'],
  ['The only message left on the wire', '電線上留下的唯一訊息'],
  ['The moment both accounts come together', '兩份證詞終於對上'],
  ['A warning arrives out of order', '順序錯亂的警訊'],
  ['The bell no one expected to hear', '無人料到的鐘聲'],
  ['Everyone is asked to stand back', '所有人被要求退後'],
  ['The shortcut exacts a price', '捷徑的代價'],
  ['A second chance to follow the tracks', '再次循著足跡的機會'],
  ['The evidence is read aloud', '證據被當眾念出'],
  ['The crowd moves toward the shore', '人群往海岸走去'],
  ['An offer at the turning point', '轉折處的提議'],
  ['The lantern gives a steady answer', '燈光穩穩地答覆'],
  ['A decision carried on to the next district', '帶往下一街區的決定'],
  ['The last thing left at the threshold', '門檻邊留下的最後一件事'],
  ['The shore changes while no one is looking', '無人注視時，岸線變了'],
];

const signal: Localized = [
  'The signal room above the quay at the hour the flood sirens fall silent',
  '洪水警報在午夜突然停下的那一刻，碼頭高處的信號室仍然亮著燈',
];
const opening: Readonly<Record<number, { title: Localized; excerpt?: Localized; ending?: true; locked?: true }>> = {
  0: {
    title: ['The keeper’s offer at the foot of the bell tower', '守塔人在鐘樓下提出的請託'],
    excerpt: [
      'The keeper presses a blue ledger into your hands. The last page reads tomorrow’s date. Someone has already crossed out the streets below the seawall.',
      '守塔人把一本藍皮手記塞到你手裡。最後一頁寫著明天的日期，海堤下那些街道的名字已被逐一劃掉。',
    ],
  },
  5: {
    title: ['The runner trapped under the flooded steps', '被困在淹水石階下的信差'],
    excerpt: [
      'You pull the runner up through the railings. She opens her fist. The note says to answer with the old bell.',
      '你把信差從欄杆間拉起來。她攤開拳頭，紙條上寫著：用舊鐘回應。',
    ],
  },
  6: { title: ['The flooded stairs beneath the quay', '碼頭底下被水淹過的石階'] },
  7: { title: ['The pilot’s crossing through the inner channel', '引航員帶你穿過內航道'] },
  8: { title: ['The listening post in the old boathouse', '老船屋裡的聽音站'] },
  10: { title: ['The blue ledger from the missing runner', '失蹤信差帶來的藍皮手記'] },
  11: { title: ['The signal desk at high tide', '漲潮時的信號台'] },
  12: {
    title: signal,
    excerpt: [
      'For a whole minute the only sound is water under the window. A wet page in the ledger matches the brass switches exactly. You can relay the warning or go back for the runner.',
      '整整一分鐘，只有窗下的水聲。手記裡一張濕透的紙，正好對上黃銅開關的位置。你可以轉達警訊，也可以回頭去找信差。',
    ],
  },
  20: {
    title: ['The lights stay on until morning', '燈火亮到天明'],
    excerpt: [
      'One by one, the lanterns answer. When day breaks, the whole quay is empty and everyone is accounted for.',
      '燈火一盞接一盞地回應。天亮時，整座碼頭已經撤空，每個人都平安。',
    ],
    ending: true,
  },
  21: { title: ['The harbor is sold under a false dawn', '假黎明下賣掉的港口'], ending: true, locked: true },
  22: { title: ['The levee breaks before the bells ring', '鐘聲未響，堤防先破'], ending: true },
};

export const stormSignalTitle = signal;
export const stormKeeperTitle = opening[0]!.title;
export const stormHiddenEndingTitle = opening[21]!.title;

type Chapter = {
  id: string;
  group: number;
  section: number;
  local: number;
  title: Localized;
  excerpt: Localized;
  ending: boolean;
  accessible: boolean;
};
type StoryEdge = { id: string; source: string; target: string; label?: Localized; unavailable?: boolean };
const chaptersPerSection = scenes.length;
const sectionsPerGroup = districts[0]!.length - 1;
const chaptersPerGroup = chaptersPerSection * sectionsPerGroup;
const chapterId = (group: number, section: number, local: number) => `storm-${group + 1}-${section + 1}-${local + 1}`;
const groupId = (group: number) => `district-${group + 1}`;
const sectionId = (group: number, section: number) => `${groupId(group)}-section-${section + 1}`;

const chapters: readonly Chapter[] = districts.flatMap(([district, ...sections], group) =>
  sections.flatMap((sectionTitle, section) =>
    scenes.map((scene, local) => {
      const special = group === 0 && section === 0 ? opening[local] : undefined;
      return {
        id: chapterId(group, section, local),
        group,
        section,
        local,
        title: special?.title ?? [`${sectionTitle[0]} — ${scene[0]}`, `${sectionTitle[1]}・${scene[1]}`],
        excerpt: special?.excerpt ?? [
          `The storm ledger opens to “${scene[0]}.” Outside ${sectionTitle[0]}, someone from ${district[0]} is waiting for an answer.`,
          `手記翻到「${scene[1]}」。在${sectionTitle[1]}外，${district[1]}有人在等一句答覆。`,
        ],
        ending: special?.ending ?? (section === sectionsPerGroup - 1 && local >= 23),
        accessible: !special?.locked && !(group === 4 && section === 2 && local >= 18),
      };
    }),
  ),
);

const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
const edges: StoryEdge[] = [];
function link(source: string, target: string, label?: Localized, unavailable = false) {
  edges.push({
    id: `${source}/${target}/${edges.length}`,
    source,
    target,
    ...(label ? { label } : {}),
    ...(unavailable ? { unavailable } : {}),
  });
}

const initial = (local: number) => chapterId(0, 0, local);
const openingChoices: readonly (readonly [source: number, target: number, label: Localized, unavailable?: boolean])[] =
  [
    [0, 5, ['Save the trapped runner', '救出被困的信差']],
    [0, 6, ['Take the flooded stairs', '走淹水的階梯'], true],
    [0, 7, ['Cross with the pilot', '跟著引航員渡河']],
    [0, 8, ['Listen for the retired bell', '聽聽那口退役的鐘']],
    [5, 10, ['Read the runner’s ledger', '閱讀信差的手記']],
    [10, 12, ['Bring the ledger to the signal room', '把手記帶到信號室']],
    [12, 5, ['Go back for the runner', '回去找信差']],
    [12, 12, ['Wait for the waterline to fall', '等水位下降']],
    [12, 20, ['Relay the warning before dawn', '在天亮前轉達警訊']],
    [12, 21, ['Hand the ledger to the tribunal', '把手記交給法庭']],
    [12, 22, ['Open the seawall immediately', '立刻打開海堤']],
  ];
for (const [source, target, label, unavailable] of openingChoices)
  link(initial(source), initial(target), label, unavailable);
for (const source of [6, 7, 11]) link(initial(source), initial(12));
link(initial(8), initial(11));

for (const chapter of chapters) {
  if (chapter.ending) continue;
  const { id, group, section, local } = chapter;
  const next = (slot: number) => chapterId(group, section, slot);
  if (local < chaptersPerSection - 1) {
    const nextPlayable = local === 19 && group === 0 && section === 0 ? 23 : local + 1;
    link(id, next(nextPlayable));
  }
  if (local < 20 && local % 5 !== 2) link(id, next(Math.floor(local / 5) * 5 + 7));
  if (local % 5 === 4 && local < 20)
    link(id, next(local - 4), ['Return before the warning is sent', '趕在警訊發出前返回']);
  if (local === 22 && section === sectionsPerGroup - 1) {
    link(id, next(24), ['Tell the city what happened', '把真相告訴全城']);
    link(id, chapterId((group + 1) % districts.length, 0, 0), ['Continue to the next district', '前往下一街區']);
  }
  if (local === 24 && section < sectionsPerGroup - 1)
    link(id, chapterId(group, section + 1, 0), ['Carry the warning onward', '把警訊帶往下一處']);
  if (local === 18 && section > 0) link(id, chapterId(group, section - 1, 7));
  if (local === 14 && section === 1) link(id, chapterId((group + 2) % districts.length, 2, 0));
}
link(initial(12), chapterId(0, 1, 0), ['Investigate the next floodgate', '查明下一道水閘的情況']);

const edgesBySource = new Map<string, StoryEdge[]>();
for (const edge of edges) {
  const outgoing = edgesBySource.get(edge.source);
  if (outgoing) outgoing.push(edge);
  else edgesBySource.set(edge.source, [edge]);
}

const revealedIds = [0, 5, 10, 12, 20].map(initial);
const travelled = new Set(
  [
    [0, 5],
    [5, 10],
    [10, 12],
    [12, 5],
    [12, 12],
    [12, 20],
  ].map(([source, target]) => `${initial(source!)}/${initial(target!)}`),
);
const revealedEdges = edges.filter((edge) => edge.label && travelled.has(`${edge.source}/${edge.target}`));
const revealedChapters = new Set(revealedIds);

export const harborLightsCounts = {
  chapters: chapters.length,
  sections: districts.length * sectionsPerGroup,
  districts: districts.length,
  edges: edges.length,
  reachedEndings: 1,
  visited: revealedIds.length,
};

export function harborLightsChapter(id: string, locale: HarborLightsLocale, scope: HarborLightsScope) {
  const chapter = chapterById.get(id);
  if (!chapter?.accessible || (scope.kind === 'revealed' && !revealedChapters.has(id))) return null;
  return { title: localizedStormText(chapter.title, locale), excerpt: localizedStormText(chapter.excerpt, locale) };
}

export function harborLightsScopeTitle(scope: HarborLightsScope, locale: HarborLightsLocale) {
  if (scope.kind === 'group') return localizedStormText(districts[scope.group]![0], locale);
  if (scope.kind === 'section') return localizedStormText(districts[scope.group]![scope.section + 1]!, locale);
  if (scope.kind === 'revealed') return localizedStormText(['My storm route', '我的風暴路線'], locale);
  if (scope.kind === 'every') return localizedStormText(['All 1,000 chapters', '全部 1,000 章'], locale);
  return localizedStormText(['Harbor atlas', '港口全圖'], locale);
}

function publicEdge(edge: StoryEdge, locale: HarborLightsLocale, taken = false): NarrataMapEdge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    ...(edge.label && { label: localizedStormText(edge.label, locale) }),
    ...(taken && { taken: true }),
  };
}

function publicChapter(
  chapter: Chapter,
  locale: HarborLightsLocale,
  point: { x: number; y: number },
  options: { revealed?: boolean; boundary?: boolean } = {},
): NarrataMapNode {
  const { id, title, ending, accessible } = chapter;
  const choices: NarrataMapChoice[] | undefined =
    options.revealed || options.boundary
      ? undefined
      : edgesBySource.get(id)?.flatMap((edge) =>
          edge.label
            ? [
                {
                  id: edge.id,
                  label: localizedStormText(edge.label, locale),
                  target: edge.target,
                  ...(edge.unavailable && { status: 'unavailable' as const }),
                },
              ]
            : [],
        );
  return {
    id,
    ...point,
    title: localizedStormText(title, locale),
    status: options.boundary ? 'boundary' : ending ? 'ending' : options.revealed ? 'visited' : 'chapter',
    ...(accessible && { href: `#chapter-${id}` }),
    ...(choices?.length && { choices }),
  };
}

function aggregateEdges(key: (chapter: Chapter) => string | undefined): NarrataMapEdge[] {
  const aggregated = new Map<string, NarrataMapEdge>();
  for (const edge of edges) {
    const source = key(chapterById.get(edge.source)!);
    const target = key(chapterById.get(edge.target)!);
    if (!source || !target || source === target) continue;
    const id = `${source}/${target}`;
    if (!aggregated.has(id)) aggregated.set(id, { id, source, target });
  }
  return [...aggregated.values()];
}

const workEdges = aggregateEdges((chapter) => groupId(chapter.group));
const sectionEdges = districts.map((_, group) =>
  aggregateEdges((chapter) => (chapter.group === group ? sectionId(group, chapter.section) : undefined)),
);

function denseAtlasLayout() {
  const positions = new Map<string, { x: number; y: number }>();
  const frames: Omit<DenseMapGroup, 'title'>[] = [];
  const columnWidth = 3_560;
  const rowHeight = 4_100;
  districts.forEach((_, group) => {
    const x = (group % 4) * columnWidth;
    const y = Math.floor(group / 4) * rowHeight;
    frames.push({ id: groupId(group), x, y, width: columnWidth - 160, height: rowHeight - 180 });
    for (let section = 0; section < sectionsPerGroup; section++) {
      const start = group * chaptersPerGroup + section * chaptersPerSection;
      const tile = chapters.slice(start, start + chaptersPerSection);
      const points = layoutNarrataMap(
        tile.map((chapter) => ({ id: chapter.id, title: '', x: 0, y: chapter.local * 64 })),
        tile.flatMap(({ id }) => edgesBySource.get(id) ?? []),
        'publication',
      );
      for (const [id, point] of points) {
        positions.set(id, { x: x + 116 + point.x, y: y + 410 + section * 704 + point.y });
      }
    }
  });
  return { positions, frames };
}

let denseLayout: ReturnType<typeof denseAtlasLayout> | undefined;

export function harborLightsMap(
  scope: HarborLightsScope,
  locale: HarborLightsLocale,
): {
  nodes: readonly NarrataMapNode[];
  edges: readonly NarrataMapEdge[];
  coordinates: 'publication' | 'reader';
  positions?: ReadonlyMap<string, { x: number; y: number }>;
  groups?: readonly DenseMapGroup[];
} {
  if (scope.kind === 'work') {
    return {
      coordinates: 'publication',
      nodes: districts.map(([title], group) => ({
        id: groupId(group),
        x: (group % 4) * 32,
        y: Math.floor(group / 4) * 64,
        title: localizedStormText(title, locale),
        status: 'group',
        enter: { cluster: group },
      })),
      edges: workEdges,
    };
  }
  if (scope.kind === 'group') {
    const { group } = scope;
    return {
      coordinates: 'publication',
      nodes: districts[group]!.slice(1).map((title, section) => ({
        id: sectionId(group, section),
        x: (section % 3) * 32,
        y: Math.floor(section / 3) * 64,
        title: localizedStormText(title, locale),
        status: 'section',
        enter: { cluster: group, partition: section },
      })),
      edges: sectionEdges[group]!,
    };
  }
  if (scope.kind === 'revealed') {
    return {
      coordinates: 'reader',
      nodes: revealedIds.map((id, index) =>
        publicChapter(chapterById.get(id)!, locale, { x: index, y: index === 2 ? 1 : 0 }, { revealed: true }),
      ),
      edges: revealedEdges.map((edge) => publicEdge(edge, locale, true)),
    };
  }
  if (scope.kind === 'every') {
    const layout = (denseLayout ??= denseAtlasLayout());
    return {
      coordinates: 'publication',
      nodes: chapters.map((chapter) => publicChapter(chapter, locale, layout.positions.get(chapter.id)!)),
      edges: edges.map((edge) => publicEdge(edge, locale)),
      positions: layout.positions,
      groups: layout.frames.map((frame, group) => ({
        ...frame,
        title: localizedStormText(districts[group]![0], locale),
      })),
    };
  }
  const { group, section } = scope;
  const start = group * chaptersPerGroup + section * chaptersPerSection;
  const tile = chapters.slice(start, start + chaptersPerSection);
  const localIds = new Set(tile.map(({ id }) => id));
  const incident = edges.filter(({ source, target }) => localIds.has(source) || localIds.has(target));
  const boundaries = new Set(
    incident.flatMap(({ source, target }) => [source, target]).filter((id) => !localIds.has(id)),
  );
  return {
    coordinates: 'publication',
    nodes: [
      ...tile.map((chapter) =>
        publicChapter(chapter, locale, { x: (chapter.local % 5) * 32, y: Math.floor(chapter.local / 5) * 64 }),
      ),
      ...[...boundaries].map((id, index) =>
        publicChapter(
          chapterById.get(id)!,
          locale,
          { x: (5 + (index % 2)) * 32, y: Math.floor(index / 2) * 64 },
          { boundary: true },
        ),
      ),
    ],
    edges: incident.map((edge) => publicEdge(edge, locale)),
  };
}
