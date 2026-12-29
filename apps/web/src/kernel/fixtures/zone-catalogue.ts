import { assetSupportEntries } from './asset-detail';
import { exampleAssets } from './asset-examples';
import { copy, series } from './configured-zones/rainfall-station';
import {
  dualStoreGame,
  games,
  otherStore,
  platformSubjectId,
  seriesBooks,
  seriesCharacters,
  seriesComic,
  seriesSubjectId,
} from './zone-examples';

export const novelZoneId = '0193cb00-0000-7000-8000-000000000003';
export const encyclopediaZoneId = '0193cb00-0000-7000-8000-000000000004';
const id = (n: number) => '0193cb00-0003-7000-8000-' + String(n).padStart(12, '0');
export const formSubjectId = id(1);
export const schemeId = id(2);
export const crossingId = id(3);
export const courierId = id(4);
export const ghostId = id(5);

export type CatalogueEntry = {
  id: string;
  type: string;
  labels: Record<string, string>;
  descriptions: Record<string, string>;
  artwork?: string;
  year?: number;
  characters?: number;
  collections?: number;
  // Item relationships are shared by the entry, its backlinks, search and the store menu.
  items?: Record<string, string[]>;
  values?: Record<string, string>;
  shopItem?: string;
};

const terminology: CatalogueEntry[] = [
  {
    id: formSubjectId,
    type: 'skos:Concept',
    labels: copy('Light novel', 'ライトノベル', '輕小說'),
    descriptions: copy(
      'A form of illustrated popular fiction.',
      '挿絵を交えた娯楽小説の一形式。',
      '常配有插畫的通俗小說形式。',
    ),
  },
  {
    id: schemeId,
    type: 'skos:ConceptScheme',
    labels: copy('Night Mail motifs', '夜行郵便モチーフ集', '夜行郵局主題詞表'),
    descriptions: copy(
      'A glossary of recurring roles and settings.',
      '繰り返し登場する役割や舞台の用語集。',
      '收錄重複出現的角色屬性與舞台設定。',
    ),
  },
  {
    id: crossingId,
    type: 'skos:Concept',
    items: { 'skos:inScheme': [schemeId] },
    labels: copy('Doorway between worlds', '異界への入り口', '異界入口'),
    descriptions: copy(
      'An ordinary place that leads somewhere impossible under a particular condition. Examples include a station in the rain and a train that collects dreams.',
      'ある条件のもとで、日常の場所が別世界に通じること。雨の日の駅や、夢を集める列車などがある。',
      '某個日常場所滿足特定條件時，便可通往另一個世界。雨天的車站和收集夢境的列車都是例子。',
    ),
  },
  {
    id: courierId,
    type: 'skos:Concept',
    items: { 'skos:inScheme': [schemeId] },
    labels: copy('Messenger', '配達人', '信使'),
    descriptions: copy(
      'A character entrusted with someone else’s message. A delivery route often brings the reader into otherwise private places.',
      '誰かの言葉を託される人物。配達の道筋が、普段は見えない暮らしを読者に見せる。',
      '受人之託傳遞訊息的角色。送信路線也讓讀者得以窺見平日難以接觸的生活。',
    ),
  },
  {
    id: ghostId,
    type: 'skos:Concept',
    items: { 'skos:inScheme': [schemeId] },
    labels: copy('Ghost guide', '幽霊の道案内', '幽靈嚮導'),
    descriptions: copy(
      'A spirit who knows a route the living have forgotten. Some can show others the way home even when they cannot return themselves.',
      '生者が忘れた道を知る霊。自分は帰れなくても、ほかの人に帰り道を教えることがある。',
      '知道活人早已遺忘之路的靈體。有時能引導別人回家，自己卻無法回去。',
    ),
  },
];

const rainbell = '0193cb00-0002-7000-8000-000000000008';
const paper = id(6);
export const stores = [
  {
    id: platformSubjectId,
    labels: copy('Tidepool Games', 'タイドプールゲームズ', '潮汐遊戲館'),
    host: 'tidepool.example',
    descriptions: copy('A catalogue of independent games.', 'インディーゲームの配信サービス。', '獨立遊戲的分發平台。'),
  },
  {
    id: otherStore,
    labels: copy('Keel Arcade', 'キールアーケード', '龍骨遊戲廳'),
    host: 'keel.example',
    descriptions: copy('An online arcade for PC games.', 'PCゲームのオンラインストア。', '提供電腦遊戲的線上商店。'),
  },
  {
    id: rainbell,
    labels: copy('Rainbell Bookshop', '雨鈴文庫オンライン書店', '雨鈴文庫網路書店'),
    host: 'rainbell.example',
    descriptions: copy(
      'An online shop for fiction and manga.',
      '小説とマンガのオンライン書店。',
      '販售小說與漫畫的網路書店。',
    ),
  },
  {
    id: paper,
    labels: copy('Paper Ferry', '紙の渡し船', '紙渡書店'),
    host: 'paperferry.example',
    descriptions: copy(
      'A digital bookshop for independent presses.',
      '独立系出版社の電子書店。',
      '獨立出版社的數位書店。',
    ),
  },
];

const [mio, ren] = [seriesCharacters[0]!, seriesCharacters[1]!];
export const pilot: CatalogueEntry = {
  id: id(7),
  type: 'wd:Q95074',
  labels: copy('Sora Nagi', '凪 空', '凪 空'),
  descriptions: copy(
    'Kite pilot in a city where the rooftops move. Sora knows each address by the sound of its wind chime.',
    '屋根の動く街の凧乗り。空は風鈴の音で届け先の家を見分ける。',
    '屋頂會移動的城市裡的風箏駕駛。空靠風鈴聲找出每一戶收件人。',
  ),
  items: { 'schema:keywords': [courierId] },
};

const books = seriesBooks.map((volume, i): CatalogueEntry => ({
  ...volume,
  collections: [156, 98, 172][i]!,
  ...(i ? { characters: i === 1 ? 100_000 : 168_000 } : {}),
  shopItem: 'rainfall-' + (i + 1),
  artwork: '0193c100-0001-7000-8000-00000000000' + [5, 7, 6][i],
  items: {
    'wdt:P179': [seriesSubjectId],
    'wdt:P7937': [formSubjectId],
    'schema:character': [mio.id, ren.id],
    'schema:keywords': [crossingId, courierId, ghostId],
    'rezics:distributedOn': [rainbell],
  },
}));

export const dreamLine: CatalogueEntry = {
  id: id(8),
  type: 'schema:Book',
  year: 2026,
  collections: 227,
  characters: 650_000,
  artwork: '0193c100-0001-7000-8000-000000000002',
  shopItem: 'dream-line',
  labels: copy('The Dream Line Lost and Found', '夢路線の忘れ物', '夢境線上的失物'),
  descriptions: copy(
    'A night train collects the things we lose in dreams. Aki pays one memory to find a childhood friend.',
    '夢の中でなくしたものを集める夜行列車。アキは幼なじみを探すため、記憶をひとつ運賃にする。',
    '夜行列車收集人們在夢裡遺失的物品。秋付出一段記憶，只為找回兒時玩伴。',
  ),
  items: {
    'wdt:P7937': [formSubjectId],
    'schema:keywords': [crossingId],
    'schema:genre': [crossingId],
    'rezics:distributedOn': [paper],
  },
};
export const summer: CatalogueEntry = {
  id: id(9),
  type: 'schema:Book',
  year: 2026,
  collections: 72,
  characters: 350_000,
  artwork: '0193c100-0001-7000-8000-000000000009',
  shopItem: 'summer-radio',
  labels: copy('Summer on the School Radio', '夏の放送部', '夏日廣播社'),
  descriptions: copy(
    'Three friends have one summer to save their school radio club.',
    '放送部の廃部を阻止したい三人に残された時間は、ひと夏だけ。',
    '三個好友只剩一個夏天能挽救即將解散的廣播社。',
  ),
  items: { 'wdt:P7937': [formSubjectId], 'rezics:distributedOn': [paper, rainbell] },
};
// A book on the same shop with a deceptively similar title, outside the literary form.
export const fieldGuide: CatalogueEntry = {
  id: id(10),
  type: 'schema:Book',
  year: 2026,
  collections: 284,
  characters: 650_000,
  shopItem: 'illustration',
  labels: copy('Illustrating Light Novels', 'ライトノベルの挿絵技法', '輕小說插畫技法'),
  descriptions: copy('An illustrator’s handbook.', '挿絵画家のための実用書。', '插畫家的實用手冊。'),
  items: { 'rezics:distributedOn': [rainbell] },
};

export const specialMembers: CatalogueEntry[] = [
  ...books,
  {
    ...seriesComic,
    artwork: '0193c100-0005-7000-8000-000000000004',
    shopItem: 'lost-property',
    items: {
      'schema:character': [ren.id],
      'schema:keywords': [ghostId, crossingId],
      'rezics:distributedOn': [rainbell],
    },
  },
];

const operator: CatalogueEntry = {
  id: id(11),
  type: 'schema:Organization',
  labels: copy('Tidepool Cooperative', 'タイドプール協同組合', '潮汐合作社'),
  descriptions: copy(
    'A group of independent studios that runs a game store.',
    '独立系スタジオが共同でゲームストアを運営するための組合。',
    '多個獨立工作室共同經營遊戲商店的合作社。',
  ),
};
export const tidepoolClient: CatalogueEntry = {
  id: id(12),
  type: 'schema:SoftwareApplication',
  labels: copy('Tidepool Desktop', 'タイドプール デスクトップ', '潮汐桌面版'),
  descriptions: copy(
    'A desktop client for browsing and installing games from Tidepool Games.',
    'タイドプールゲームズで配信中のゲームを探してインストールできるデスクトップアプリ。',
    '用來瀏覽與安裝潮汐遊戲館遊戲的桌面應用程式。',
  ),
  items: { 'rezics:clientOf': [platformSubjectId] },
};

export const catalogue: CatalogueEntry[] = [
  operator,
  tidepoolClient,
  ...specialMembers,
  dreamLine,
  summer,
  fieldGuide,
  { ...series, type: 'schema:BookSeries', id: seriesSubjectId },
  { ...mio, items: { 'schema:keywords': [courierId] } },
  { ...ren, items: { 'schema:keywords': [ghostId] } },
  pilot,
  ...terminology,
  ...stores.map((store): CatalogueEntry => ({
    ...store,
    type: 'rezics:Platform',
    ...(store.id === platformSubjectId ? { items: { 'rezics:operatedBy': [operator.id] } } : {}),
  })),
  ...games.map(({ platforms, ...game }) => ({
    ...game,
    shopItem: game.labels.en.toLowerCase().replaceAll(' ', '-'),
    items: {
      'rezics:distributedOn': platforms,
      ...(game.id === dualStoreGame.id ? { 'schema:character': [pilot.id], 'schema:keywords': [courierId] } : {}),
    },
  })),
  ...exampleAssets,
  ...assetSupportEntries(exampleAssets),
];

export const entryById = new Map(catalogue.map((entry) => [entry.id, entry]));
