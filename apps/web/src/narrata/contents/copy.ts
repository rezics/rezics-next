import type { Locale } from '../../paraglide/runtime';

export function contentsCopy(locale: Locale) {
  const t = (en: string, zh: string, tw: string) => (locale === 'zh-Hans' ? zh : locale === 'zh-Hant' ? tw : en);
  return {
    route: t('Story route', '故事路线', '故事路線'),
    chapters: t('Chapters', '章节目录', '章節目錄'),
    show: t('Show spoilers', '显示剧透', '顯示劇透'),
    unknown: t('Unexplored', '未探索', '未探索'),
    unchosen: t('Not chosen', '未选择', '未選擇'),
    disabled: t('Unavailable', '暂不可选', '暫時無法選擇'),
    current: t('Current', '当前', '目前'),
    ending: t('Ending', '结局', '結局'),
    visit: t('Visit', '访问', '造訪'),
    revisit: t('Return to this step', '回到这一步', '回到這一步'),
    preview: t('Read without changing your save', '自由阅读，不影响存档', '自由閱讀，不影響存檔'),
    unavailable: t('Chapter unavailable', '章节暂不可用', '章節暫時無法閱讀'),
    explore: t('Explore this branch', '查看后续分支', '查看後續分支'),
    reveal: t('Show destination', '显示去向', '顯示去向'),
    back: t('Previous branch', '上一级分支', '上一層分支'),
    return: t('My route', '回到我的路线', '回到我的路線'),
    rejoin: t('Rejoins your route', '回到已读路线', '回到已讀路線'),
    loop: t('Loops back', '回到前文', '回到前文'),
    more: t('More choices', '更多选项', '更多選項'),
    earlier: t('Earlier steps', '此前的步骤', '先前的步驟'),
    recent: t('Recent steps', '最近的步骤', '最近的步驟'),
    failed: t('The story route could not load.', '无法加载故事路线。', '無法載入故事路線。'),
  };
}
