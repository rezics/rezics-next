import type { NarrataMapChoiceStatus, NarrataMapStatus } from './map-model';

export interface NarrataMapLabels {
  readonly back: string;
  readonly browseMap: string;
  readonly browseChapters: string;
  readonly chapterUnavailable: string;
  readonly choices: string;
  readonly close: string;
  readonly drillDown: string;
  readonly empty: string;
  readonly fitView: string;
  readonly findOnMap: string;
  readonly noMatches: string;
  readonly findChapter: string;
  readonly noChaptersFound: string;
  readonly mapGestures: string;
  readonly choiceEdge: string;
  readonly returnEdge: string;
  readonly mapControls: string;
  readonly openChapter: string;
  readonly related: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  readonly status: Readonly<Record<NarrataMapStatus, string>>;
  readonly choiceStatus: Readonly<Record<NarrataMapChoiceStatus, string>>;
}

export function narrataMapLabels(locale: string): NarrataMapLabels {
  const t = (en: string, zh: string, tw: string) => (locale === 'zh-Hans' ? zh : locale === 'zh-Hant' ? tw : en);
  return {
    back: t('Back to previous map', '返回上一级地图', '返回上一層地圖'),
    browseMap: t('Browse map locations', '浏览地图地点', '瀏覽地圖地點'),
    browseChapters: t('Browse chapters', '浏览章节', '瀏覽章節'),
    chapterUnavailable: t('This chapter is unavailable.', '此章节暂不可用。', '目前無法閱讀此章節。'),
    choices: t('Choices', '选项', '選項'),
    close: t('Close details', '关闭详情', '關閉詳細資料'),
    drillDown: t('Open detailed map', '打开详细地图', '開啟詳細地圖'),
    empty: t('There are no chapters to show yet.', '暂时没有可显示的章节。', '目前沒有可顯示的章節。'),
    findOnMap: t('Find on map', '在此地图上查找', '在此地圖上尋找'),
    noMatches: t('No matches on this map', '此地图上没有匹配项', '此地圖上沒有符合的項目'),
    findChapter: t('Find chapter', '查找章节', '尋找章節'),
    noChaptersFound: t('No matching chapters', '没有匹配的章节', '沒有符合的章節'),
    mapGestures: t('Scroll or pinch to zoom · Drag to move', '滚轮或双指缩放 · 拖动平移', '滾輪或雙指縮放・拖曳平移'),
    choiceEdge: t('Choice', '选项', '選項'),
    returnEdge: t('Return or loop', '回流或循环', '回流或循環'),
    fitView: t('Fit map to view', '显示整张地图', '顯示整張地圖'),
    mapControls: t('Map controls', '地图控件', '地圖控制項'),
    openChapter: t('Open chapter', '打开章节', '開啟章節'),
    related: t('Connected points', '相连节点', '相連節點'),
    zoomIn: t('Zoom in', '放大', '放大'),
    zoomOut: t('Zoom out', '缩小', '縮小'),
    status: {
      visited: t('Visited', '已访问', '已造訪'),
      ending: t('Ending reached', '已达成结局', '已達成結局'),
      chapter: t('Chapter', '章节', '章節'),
      group: t('Group', '分组', '分組'),
      section: t('Section', '分区', '分區'),
      boundary: t('Outside this section', '在此分区之外', '在此分區之外'),
    },
    choiceStatus: {
      taken: t('Taken', '已选择', '已選擇'),
      available: t('Available', '可选择', '可選擇'),
      unavailable: t('Unavailable', '不可选择', '無法選擇'),
    },
  };
}

export const defaultNarrataMapLabels = narrataMapLabels('en');
