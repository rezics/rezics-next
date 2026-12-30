import { UI_LOCALES } from '@rezics/composition';
import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

const labels = {
  'rezics:Collection': ['收藏集', '收藏集', 'コレクション'],
  'rezics:DocumentWork': ['文档', '文件作品', 'ドキュメント'],
  'rezics:GameBundle': ['游戏合集', '遊戲合輯', 'ゲームセット'],
  'rezics:GameEdition': ['游戏版本', '遊戲版本', 'ゲームの版'],
  'rezics:GameEnding': ['结局', '結局', 'エンディング'],
  'rezics:GameLevel': ['关卡', '關卡', 'ステージ'],
  'rezics:GameQuest': ['任务', '任務', 'クエスト'],
  'rezics:GameRoute': ['游戏路线', '遊戲路線', '攻略ルート'],
  'rezics:Performance': ['现场表演', '現場演出', '実演'],
  'rezics:RecipeStep': ['食谱步骤', '食譜步驟', '調理手順'],
  'rezics:Scene': ['场景', '場景', 'シーン'],
  'rezics:SoftwareComponent': ['软件组件', '軟體元件', 'ソフトウェア部品'],
  'rezics:VideoWork': ['视频作品', '影片作品', '映像作品'],
  'rezics:AIModelFamily': ['AI 模型家族', 'AI 模型家族', 'AI モデルファミリー'],
  'rezics:AIModel': ['AI 模型', 'AI 模型', 'AI モデル'],
  'rezics:AIModelRelease': ['AI 模型发行版', 'AI 模型發行版', 'AI モデルのリリース'],
  'rezics:Benchmark': ['基准测试', '基準測試', 'ベンチマーク'],
  'rezics:CreativeAsset': ['创作素材', '創作素材', '制作素材'],
  'rezics:AssetVersion': ['素材版本', '素材版本', '素材バージョン'],
  'rezics:Package': ['软件包', '套件', 'パッケージ'],
  'rezics:PackageRelease': ['软件包发行版', '套件發行版', 'パッケージリリース'],
  'rezics:GameElement': ['游戏元素', '遊戲元素', 'ゲーム要素'],
  'rezics:Platform': ['平台', '平台', 'プラットフォーム'],
  'rezics:AnimeRelease': ['动画发行版', '動畫發行版', 'アニメ刊行版'],
  'wd:Q2095': ['食物', '食物', '食品'],
  'wd:Q2620972': ['故事篇章', '故事篇章', 'ストーリー編'],
  'schema:Episode': ['单集或单期', '單集或單期', 'エピソード'],
  'schema:Movie': ['电影', '電影', '映画'],
  'schema:TVSeason': ['季', '季', 'シーズン'],
  'schema:TVSeries': ['剧集或节目', '影集或節目', '連続番組・配信シリーズ'],
  'bf:Instance': ['版本', '版本', '版'],
  'schema:Book': ['书籍', '書籍', '書籍'],
  'schema:Chapter': ['章节', '章節', '章'],
  'schema:MusicComposition': ['音乐作品', '音樂作品', '楽曲'],
  'wd:Q95074': ['角色', '角色', 'キャラクター'],
  'skos:Concept': ['概念', '概念', '概念'],
  'skos:ConceptScheme': ['概念体系', '概念體系', '概念体系'],
  'schema:Organization': ['组织', '組織', '組織'],
  'schema:Person': ['人物', '人物', '人物'],
  'schema:SoftwareApplication': ['软件应用程序', '軟體應用程式', 'ソフトウェアアプリケーション'],
  'rezics:SoftwareRelease': ['软件发行版', '軟體發行版', 'ソフトウェアリリース'],
  'schema:ProductModel': ['设备型号', '裝置型號', '機器モデル'],
  'schema:GameServer': ['游戏服务器', '遊戲伺服器', 'ゲームサーバー'],
  'schema:VideoGame': ['电子游戏', '電子遊戲', 'コンピュータゲーム'],
  'wd:Q209163': ['追加内容', '追加內容', '追加コンテンツ'],
  'wd:Q20631656': ['版本', '版本', 'リリース'],
  'schema:PublicationVolume': ['卷', '卷', '巻'],
  'schema:ComicSeries': ['漫画', '漫畫', '漫画'],
  'schema:Recipe': ['食谱', '食譜', 'レシピ'],
  'schema:BookSeries': ['丛书', '叢書', '叢書'],
  'wd:Q7725310': ['系列', '系列', 'シリーズ'],
  'wd:Q689445': ['视觉小说', '視覺小說', 'ビジュアルノベル'],
  'schema:MusicAlbum': ['音乐专辑', '音樂專輯', 'アルバム'],
  'schema:MusicRelease': ['音乐发行', '音樂發行', 'リリース'],
  'schema:MusicRecording': ['录音', '錄音', '録音'],
  'schema:Place': ['地点', '地點', '場所'],
  'schema:AdministrativeArea': ['行政区', '行政區', '行政区域'],
  'schema:City': ['城市', '城市', '都市'],
  'schema:Country': ['国家', '國家', '国'],
  'schema:Event': ['活动', '活動', 'イベント'],
  'schema:MusicVenue': ['音乐场所', '音樂場所', '音楽会場'],
  'schema:MusicEvent': ['音乐活动', '音樂活動', '音楽イベント'],
  'wd:Q34379': ['乐器', '樂器', '楽器'],
  'schema:MediaObject': ['媒体对象', '媒體物件', 'メディアオブジェクト'],
  'schema:Quotation': ['引文', '引文', '引用'],
  'rezics:ReleaseGroup': ['发布组', '發佈組', 'リリースグループ'],
};

test('every type a page shows reads as an interface word in Chinese and Japanese', () => {
  expect(Object.keys(bundledRelease.types).sort()).toEqual(Object.keys(labels).sort());
  for (const [key, expected] of Object.entries(labels)) {
    expect(['zh-Hans', 'zh-Hant', 'ja'].map((tag) => bundledRelease.types[key]!.labels[tag])).toEqual(expected);
  }
});

test('the series and video form choices have guidance in every UI locale', () => {
  for (const locale of UI_LOCALES) {
    for (const term of [bundledRelease.types['schema:TVSeries'], bundledRelease.properties['rezics:videoForm']]) {
      expect(term?.descriptions?.[locale]?.trim().length).toBeGreaterThan(0);
    }
  }
});
