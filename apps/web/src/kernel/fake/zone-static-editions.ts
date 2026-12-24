import type { CompositionDocument, CompositionNode } from '@rezics/composition';
import type { ZonePageResponse } from '../../zones/appearance.ts';

// Authored Storybook documents, never installed sites or evidence of a live catalogue.
// Keep this catalogue out of the product reader; only the fake transport and stories import it.
type Copy = { en: string; 'zh-Hant': string; 'zh-Hans': string };
const t = (en: string, traditional: string, simplified: string): Copy => ({
  en,
  'zh-Hant': traditional,
  'zh-Hans': simplified,
});

type Edition = {
  id: string;
  section: Copy;
  name: Copy;
  deck: Copy;
  specimen: string;
  caption: Copy;
  guide: Copy;
  note: Copy;
  observation: Copy;
  exercise: Copy;
};

export const editions = {
  book: {
    id: '0193c900-0000-7000-8000-000000000001',
    section: t('Book', '書籍', '图书'),
    name: t('The Marginalia Room', '書頁邊緣', '书页边缘'),
    deck: t(
      'A reading room for the details a first reading leaves behind: a changed verb, an unreliable voice, a sentence that only makes sense at the end.',
      '重讀時才浮現的細節：換掉的動詞、不可靠的聲音，還有讀到結尾才明白的那句話。',
      '重读时才浮现的细节：换掉的动词、不可靠的声音，还有读到结尾才明白的那句话。',
    ),
    specimen: 'Aa',
    caption: t(
      'A change in type can change the voice of a page.',
      '字形一變，紙上的聲音也跟著變。',
      '字形一变，纸上的声音也跟着变。',
    ),
    guide: t('Read a sentence twice', '把一句話讀兩遍', '把一句话读两遍'),
    note: t(
      'On the first pass, read for what happened. On the second, notice whose vocabulary tells you it happened.',
      '第一遍讀事件。第二遍留意，是誰的用字讓你相信事件如此發生。',
      '第一遍读事件。第二遍留意，是谁的用字让你相信事件如此发生。',
    ),
    observation: t(
      'A narrator can repeat a character’s words without using quotation marks. The shift is often only a single adjective.',
      '敘述者可以不用引號便借走角色的聲音，有時只靠一個形容詞。',
      '叙述者可以不用引号便借走角色的声音，有时只靠一个形容词。',
    ),
    exercise: t(
      'Mark the first word that sounds unlike the narrator. Read the sentence aloud with and without it.',
      '圈出第一個不像敘述者會說的詞。保留和刪去它，各朗讀一次。',
      '圈出第一个不像叙述者会说的词。保留和删去它，各朗读一次。',
    ),
  },
  series: {
    id: '0193c900-0000-7000-8000-000000000002',
    section: t('Series', '系列', '系列'),
    name: t('The Long Arc', '長線敘事', '长线叙事'),
    deck: t(
      'A notebook on what survives between volumes: unfinished promises, returning places, and a line whose meaning changes three books later.',
      '筆記記下穿越卷與卷的事物：未竟的約定、重返的地方，以及三冊後才改變意義的一句話。',
      '笔记记下穿越卷与卷的事物：未竟的约定、重返的地方，以及三册后才改变意义的一句话。',
    ),
    specimen: 'I · III',
    caption: t('The same place, several volumes apart.', '相同的地方，中間隔了幾冊。', '相同的地方，中间隔了几册。'),
    guide: t('Trace one return', '追蹤一次重返', '追踪一次重返'),
    note: t(
      'Compare two visits to one place rather than summarising every volume in between.',
      '比較兩次造訪同一地點，而不是概述中間所有分卷。',
      '比较两次造访同一地点，而不是概述中间所有分卷。',
    ),
    observation: t(
      'A place can stay unchanged while the protagonist no longer belongs there.',
      '地方沒有變，主角卻可能已不再屬於那裡。',
      '地方没有变，主角却可能已不再属于那里。',
    ),
    exercise: t(
      'Write one detail the visits share, then one detail only the returning character would notice.',
      '記下兩次造訪共有的一個細節，再寫一個只有歸人會注意的細節。',
      '记下两次造访共有的一个细节，再写一个只有归人会注意的细节。',
    ),
  },
  visualNovel: {
    id: '0193c900-0000-7000-8000-000000000003',
    section: t('Visual novel', '視覺小說', '视觉小说'),
    name: t('After the Choice', '選擇之後', '选择之后'),
    deck: t(
      'A route notebook that starts at the fork, not the ending. Compare what two readings of the same scene let you know.',
      '一本從岔路而非結局開始的路線筆記。比較同一幕的兩種讀法，各自讓你知道了什麼。',
      '一本从岔路而非结局开始的路线笔记。比较同一幕的两种读法，各自让你知道了什么。',
    ),
    specimen: 'A / B',
    caption: t(
      'One prompt; two versions of the next line.',
      '同一個提示，下一句卻有兩種版本。',
      '同一个提示，下一句却有两种版本。',
    ),
    guide: t('Compare the fork', '對照分岔點', '对照分岔点'),
    note: t(
      'Save immediately before a choice. Replay just the next exchange on each branch, before the paths grow too different.',
      '在選項前存檔。各重播其後一段對話，趁兩條路還可以比較。',
      '在选项前存档。各重播其后一段对话，趁两条路还可以比较。',
    ),
    observation: t(
      'The first difference may be a pause, a portrait, or an omitted reply rather than a new scene.',
      '最早的差異可能只是停頓、立繪或被略過的一句答覆，而非新場景。',
      '最早的差异可能只是停顿、立绘或被略过的一句答复，而非新场景。',
    ),
    exercise: t(
      'Describe the choice without naming the ending. What did the player know when answering?',
      '不要提到結局，試著描述這個選擇。玩家回答時知道什麼？',
      '不要提到结局，试着描述这个选择。玩家回答时知道什么？',
    ),
  },
  game: {
    id: '0193c900-0000-7000-8000-000000000004',
    section: t('Game', '遊戲', '游戏'),
    name: t('Input / Response', '輸入與回應', '输入与回应'),
    deck: t(
      'Small studies in game feel. Break one familiar action into its input, its response, and the moment the player can act again.',
      '從一個熟悉的動作入手，分辨按下按鍵、看見反應，以及再次可以操作的時刻。',
      '从一个熟悉的动作入手，分辨按下按键、看见反应，以及再次可以操作的时刻。',
    ),
    specimen: '↓ ↑',
    caption: t('Press, release, recover.', '按下、放開、恢復動作。', '按下、放开、恢复动作。'),
    guide: t('Study a jump', '觀察一次跳躍', '观察一次跳跃'),
    note: t(
      'Repeat a jump from the same spot. Change only when you release the button.',
      '從同一個位置重複起跳，只改變放開按鍵的時間。',
      '从同一个位置重复起跳，只改变放开按键的时间。',
    ),
    observation: t(
      'A short tap and a long press can share a launch but describe different arcs.',
      '輕點和長按可能有相同起跳瞬間，卻畫出不同弧線。',
      '轻点和长按可能有相同起跳瞬间，却画出不同弧线。',
    ),
    exercise: t(
      'Mark the takeoff, apex and first controllable frame after landing. Which moment changed?',
      '標記起跳、最高點及落地後第一個可操作畫面。哪個時刻改變了？',
      '标记起跳、最高点及落地后第一个可操作画面。哪个时刻改变了？',
    ),
  },
  anime: {
    id: '0193c900-0000-7000-8000-000000000005',
    section: t('Anime', '動畫', '动画'),
    name: t('Held Frames', '停格之間', '停格之间'),
    deck: t(
      'A shot can keep moving after the drawing stops. This screening notebook follows timing, off-screen sound, and the cut that arrives late.',
      '畫面停下後，鏡頭仍可能前進。這本放映筆記沿著節奏、畫外聲和遲來的剪接往下看。',
      '画面停下后，镜头仍可能前进。这本放映笔记沿着节奏、画外声和迟来的剪接往下看。',
    ),
    specimen: 'Ⅱ',
    caption: t(
      'A held drawing is not necessarily a pause in the scene.',
      '畫面停住，不代表場景也停住了。',
      '画面停住，不代表场景也停住了。',
    ),
    guide: t('Listen to the hold', '聽停格裡的聲音', '听停格里的声音'),
    note: t(
      'Watch one held shot with sound, then again muted. Pay attention to what still seems to move.',
      '選一段停格，有聲、靜音各看一次。留意什麼仍然讓你感覺在動。',
      '选一段停格，有声、静音各看一次。留意什么仍然让你感觉在动。',
    ),
    observation: t(
      'A distant train or a fading breath can pull attention across a perfectly still drawing.',
      '遠去的列車或逐漸消失的呼吸，都能牽動你在靜止畫面上的目光。',
      '远去的列车或逐渐消失的呼吸，都能牵动你在静止画面上的目光。',
    ),
    exercise: t(
      'Write down the instant you expected the cut. Did the image or the sound set that expectation?',
      '記下你預感要切鏡的瞬間。那個預期來自影像還是聲音？',
      '记下你预感要切镜的瞬间。那个预期来自影像还是声音？',
    ),
  },
  manga: {
    id: '0193c900-0000-7000-8000-000000000006',
    section: t('Manga', '漫畫', '漫画'),
    name: t('Between Panels', '格與格之間', '格与格之间'),
    deck: t(
      'A close-reading desk for the white space of a comics page: time skipped, gestures completed off-panel, and the turn that hides a reveal.',
      '從漫畫的一片留白讀起：跳過的時間、格外完成的動作，還有翻頁後才揭開的事。',
      '从漫画的一片留白读起：跳过的时间、格外完成的动作，还有翻页后才揭开的事。',
    ),
    specimen: '▣ ▢',
    caption: t(
      'Two adjacent panels, one unseen interval.',
      '相鄰兩格，中間有一段看不見的時間。',
      '相邻两格，中间有一段看不见的时间。',
    ),
    guide: t('Read the gutter', '讀一段格間', '读一段格间'),
    note: t(
      'Choose two consecutive panels. Describe exactly what the reader supplies between them.',
      '選兩個連續的分格。寫出是讀者補完了其中哪件事。',
      '选两个连续的分格。写出是读者补完了其中哪件事。',
    ),
    observation: t(
      'A hand reaching for a door and a room already empty can imply more than a page of motion.',
      '伸向門把的手，下一格已空的房間，可能比一頁動作交代更多。',
      '伸向门把的手，下一格已空的房间，可能比一页动作交代更多。',
    ),
    exercise: t(
      'Imagine adding one panel between them. What would become clearer, and what would lose its force?',
      '想像在兩格間補一格。什麼會更清楚？什麼會因此失去力量？',
      '想象在两格间补一格。什么会更清楚？什么会因此失去力量？',
    ),
  },
  character: {
    id: '0193c900-0000-7000-8000-000000000007',
    section: t('Character', '角色', '角色'),
    name: t('The Second Voice', '第二種聲音', '第二种声音'),
    deck: t(
      'A character study through speech: where a person interrupts, what they refuse to name, and how their words change with the listener.',
      '從說話方式接近一個人：在哪裡打斷、拒絕說出什麼，以及面對不同聽者時如何改口。',
      '从说话方式接近一个人：在哪里打断、拒绝说出什么，以及面对不同听者时如何改口。',
    ),
    specimen: '“ ”',
    caption: t(
      'A voice is also made of what stays unsaid.',
      '沒說出口的話，也是聲音的一部分。',
      '没说出口的话，也是声音的一部分。',
    ),
    guide: t('Follow a change of address', '追蹤一次稱呼變化', '追踪一次称呼变化'),
    note: t(
      'Find two conversations with different listeners. Keep the speaker fixed.',
      '找出面對不同聽者的兩段對話，說話者保持相同。',
      '找出面对不同听者的两段对话，说话者保持相同。',
    ),
    observation: t(
      'A nickname replaced by a full name can change the distance between two people in one beat.',
      '暱稱一下換成全名，兩人的距離可能在一拍之間改變。',
      '昵称一下换成全名，两人的距离可能在一拍之间改变。',
    ),
    exercise: t(
      'Quote only the form of address. What would a stranger miss that the other character hears?',
      '只記下稱呼。另一個角色聽到了什麼，而陌生人可能聽不出來？',
      '只记下称呼。另一个角色听到了什么，而陌生人可能听不出来？',
    ),
  },
  recipe: {
    id: '0193c900-0000-7000-8000-000000000008',
    section: t('Recipe', '食譜', '食谱'),
    name: t('The Kitchen Index', '廚房索引', '厨房索引'),
    deck: t(
      'A kitchen notebook about decisions you can make by sight, sound, and touch before a timer tells you anything.',
      '記下計時器響起前就能做的判斷：看顏色、聽聲音、辨觸感。',
      '记下计时器响起前就能做的判断：看颜色、听声音、辨触感。',
    ),
    specimen: '1 : 2',
    caption: t(
      'A ratio is a starting point, not a description of texture.',
      '比例是起點，不能代替對質地的描述。',
      '比例是起点，不能代替对质地的描述。',
    ),
    guide: t('Read the pan', '觀察鍋裡的變化', '观察锅里的变化'),
    note: t(
      'For an onion slowly softening in a pan, record signs of change rather than a fixed number of minutes.',
      '洋蔥在鍋中慢慢變軟時，記下變化的跡象，而非固定分鐘數。',
      '洋葱在锅中慢慢变软时，记下变化的迹象，而非固定分钟数。',
    ),
    observation: t(
      'The sound changes as moisture leaves; translucent edges arrive before deep colour.',
      '水分散去，聲音也跟著變；邊緣先變半透明，之後才會出現較深的色澤。',
      '水分散去，声音也跟着变；边缘先变半透明，之后才会出现较深的色泽。',
    ),
    exercise: t(
      'Write a cue someone else could see or hear without looking at a clock.',
      '寫下一個別人不看時鐘也能辨識的視覺或聲音線索。',
      '写下一个别人不看时钟也能辨识的视觉或声音线索。',
    ),
  },
} satisfies Record<string, Edition>;

const directoryId = '0193c900-0000-7000-8000-000000000000';
const directoryName = t('The Zone Reading Room', '專區閱覽室', '专区阅览室');
const guideTitle = t('Field note', '觀察筆記', '观察笔记');
const closer = t('Look closer', '仔細看', '仔细看');
const experiment = t('Try it yourself', '親自試試', '亲自试试');

const extraSections: Record<string, { route: string; title: Copy; body: Copy }> = {
  [editions.book.id]: { route: 'reading-notes', title: closer, body: editions.book.observation },
  [editions.game.id]: { route: 'practice', title: experiment, body: editions.game.exercise },
};

export function staticEditionSections(edition: Edition): { route: string; title: Copy }[] {
  const extra = extraSections[edition.id];
  return [{ route: 'guide', title: edition.guide }, ...(extra ? [{ route: extra.route, title: extra.title }] : [])];
}
const plate = t('Specimen', '觀察標本', '观察样本');
const issue = t('Field study', '觀察專題', '观察专题');
const directoryLink = t('All eight editions', '瀏覽全部八個專區', '浏览全部八个专区');

const text = (id: string, value: string | Copy): CompositionNode => ({ type: 'Text', props: { id, text: value } });
const heading = (id: string, level: number, value: Copy): CompositionNode => ({
  type: 'Heading',
  props: { id, level, text: value },
});
const slot = (id: string, name: string, children: CompositionNode[]): CompositionNode => ({
  type: 'Slot',
  props: { id, name, children },
});
const columns = (
  id: string,
  start: CompositionNode[],
  end: CompositionNode[],
  split: 'start' | 'even' = 'start',
): CompositionNode => ({ type: 'Columns', props: { id, split, start, end } });
const links = (id: string, items: { label: Copy; href: string }[]): CompositionNode => ({
  type: 'LinkGrid',
  props: { id, links: items },
});
const path = (id: string, route?: string) => '/zones/' + id + (route ? '/' + route : '');
const document = (content: CompositionNode[]): CompositionDocument => ({ root: { props: {} }, content });

function opening(section: Copy, name: Copy, deck: Copy, sample: string, caption: Copy) {
  return slot('opening', 'hero', [
    columns(
      'opening-spread',
      [text('section', section), heading('title', 1, name), text('deck', deck)],
      [slot('specimen', 'aside', [text('specimen-label', plate), text('sample', sample), text('caption', caption)])],
    ),
  ]);
}

export const zoneEditionDirectoryPath = path(directoryId);
export const zoneEditionPath = (key: keyof typeof editions) => path(editions[key].id);

const directoryDocument = document([
  opening(
    t('Static Zone previews', '靜態專區預覽', '静态专区预览'),
    directoryName,
    t(
      'Eight small publications. Open one for a short study in how books, games, images and other forms tell their stories. These are authored examples, not live catalogue results.',
      '八本小刊物，從書籍、遊戲、影像到其他形式，各自挑一個值得細讀的問題。此處是編寫好的預覽，不是即時目錄結果。',
      '八本小刊物，从书籍、游戏、影像到其他形式，各自挑一个值得细读的问题。此处是编写好的预览，不是实时目录结果。',
    ),
    '01—08',
    t(
      'Eight editions, each with a field note you can open.',
      '八個專區，每個專區都有一篇可開啟的觀察筆記。',
      '八个专区，每个专区都有一篇可打开的观察笔记。',
    ),
  ),
  heading('directory-title', 2, t('Choose an edition', '選一本刊物', '选一本刊物')),
  links(
    'all-editions',
    Object.values(editions).map((item) => ({
      href: path(item.id),
      label: t(
        item.section.en + ' · ' + item.name.en,
        item.section['zh-Hant'] + ' · ' + item.name['zh-Hant'],
        item.section['zh-Hans'] + ' · ' + item.name['zh-Hans'],
      ),
    })),
  ),
]);

function editionDocument(item: Edition, guide: boolean): CompositionDocument {
  if (guide)
    return document([
      opening(guideTitle, item.guide, item.note, item.specimen, item.caption),
      columns(
        'field-note',
        [heading('observe', 2, closer), text('observation', item.observation)],
        [heading('exercise-title', 2, experiment), text('exercise', item.exercise)],
        'even',
      ),
      links('return-links', [
        { label: item.name, href: path(item.id) },
        { label: directoryLink, href: path(directoryId) },
      ]),
    ]);
  return document([
    opening(item.section, item.name, item.deck, item.specimen, item.caption),
    columns(
      'featured',
      [text('index', issue), heading('guide-title', 2, item.guide), text('note', item.note)],
      [heading('observation-title', 2, closer), text('observation', item.observation)],
      'even',
    ),
    links('destinations', [
      { label: item.guide, href: path(item.id, 'guide') },
      { label: directoryLink, href: path(directoryId) },
    ]),
  ]);
}

function response(
  id: string,
  labels: Copy,
  routes: string[],
  route: string,
  doc: CompositionDocument,
): ZonePageResponse {
  return {
    profile: 'synthetic:static-zone-edition',
    template: { scope: 'route', key: route },
    document: doc,
    reads: {},
    zone: {
      id,
      revision: '1',
      labels,
      primaryLanguage: 'en',
      visibility: 'public',
      appearance: { surface: 'flat', density: 'comfortable', headingScale: 'lg' },
      navigation: routes.map((key) => ({ route: key })),
    },
  };
}

export const directoryPageSize = 12;
const sampleEditions = Object.values(editions);
// Each catalogue entry opens the same named edition in the static reader.
const directoryNames = [
  editions.book.name,
  t(
    'Second Playthrough — An Archive of Branching Stories and Alternate Endings',
    '再次遊玩：分歧故事與多重結局檔案',
    '再次游玩：分支故事与多重结局档案',
  ),
  ...sampleEditions.slice(2).map(({ name }) => name),
  t('Notes in Pencil', '鉛筆札記', '铅笔札记'),
  editions.series.name,
  t('Branch Lines', '故事支線', '故事支线'),
  t('The Jump Lab', '跳躍實驗室', '跳跃实验室'),
  t('Still in Motion', '動中的靜', '动中的静'),
  t('Reading the Gutter', '讀懂格間留白', '读懂格间留白'),
  t('Voices off Stage', '幕後之聲', '幕后之声'),
  t('The Recipe Box', '食譜盒', '食谱盒'),
  t('A Second Reading', '再讀一遍', '再读一遍'),
  t('Across Volumes', '跨卷追蹤', '跨卷追踪'),
  t('The Unchosen Path', '未選之路', '未选之路'),
  t('A Feel for Games', '遊戲手感', '游戏手感'),
  t('The Animation Desk', '動畫工作臺', '动画工作台'),
  t('Panel by Panel', '逐格閱讀', '逐格阅读'),
  t('Character Studies', '角色研究', '角色研究'),
  t('Kitchen Notebook', '廚房筆記', '厨房笔记'),
  t('The Close Reading Club', '細讀俱樂部', '细读俱乐部'),
];
export const largeDirectoryEditions: Edition[] = directoryNames.map((name, index) => ({
  ...sampleEditions[index % sampleEditions.length]!,
  id: `0193c901-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
  name,
}));
const editionsById = new Map([...sampleEditions, ...largeDirectoryEditions].map((edition) => [edition.id, edition]));

// Undefined means an unrelated fixture. Null means this known Zone has no such route.
export function readStaticEdition(id: string, route: string): ZonePageResponse | undefined | null {
  if (id === directoryId) return route === '' ? response(id, directoryName, [''], route, directoryDocument) : null;
  const item = editionsById.get(id);
  if (!item) return undefined;
  const routes = ['', ...staticEditionSections(item).map((section) => section.route)].sort();
  const extra = extraSections[id];
  if (extra?.route === route)
    return response(
      id,
      item.name,
      routes,
      route,
      document([heading('extra-title', 1, extra.title), text('extra-copy', extra.body)]),
    );
  if (route !== '' && route !== 'guide') return null;
  return response(id, item.name, routes, route, editionDocument(item, route === 'guide'));
}
