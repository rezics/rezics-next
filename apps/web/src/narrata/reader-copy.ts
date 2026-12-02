import { readerMessages } from '@rezics/narrata/react';
import type { Locale } from '../paraglide/runtime';
import { narrataMapLabels } from './map/map-copy';

export function narrataReaderCopy(locale: Locale) {
  const t = (en: string, zh: string, tw: string) => (locale === 'zh-Hans' ? zh : locale === 'zh-Hant' ? tw : en);
  const unavailable = t('Interactive reading is unavailable.', '互动阅读暂不可用。', '互動閱讀暫時無法使用。');
  return {
    unavailable,
    mapLabels: narrataMapLabels(locale),
    messages: {
      ...readerMessages,
      loading: t('Opening story…', '正在打开故事…', '正在開啟故事…'),
      unavailable: t('Content unavailable', '内容暂不可用', '內容暫時無法使用'),
      incompatible: t('Content cannot be displayed', '无法显示内容', '無法顯示內容'),
      error: t('Unable to update the story.', '无法更新故事。', '無法更新故事。'),
      retry: t('Try again', '重试', '重試'),
      reload: t('Reload saved progress', '重新加载存档', '重新載入存檔'),
      saving: t('Saving…', '正在保存…', '正在儲存…'),
      saved: t('Saved', '已保存', '已儲存'),
      choices: t('Available choices', '可用选项', '可用選項'),
      previous: t('Previous step', '上一步', '上一步'),
      next: t('Next step', '下一步', '下一步'),
      finished: t('Ending reached', '已达成结局', '已達成結局'),
    },
    entrance: t('Interactive reading', '互动阅读', '互動閱讀'),
    contents: t('Book contents', '目录', '目錄'),
    route: t('My route', '我的路线', '我的路線'),
    full: t('Full story map', '完整剧情地图', '完整劇情地圖'),
    loadingMap: t('Loading map…', '正在加载地图…', '正在載入地圖…'),
    mapUnavailable: t('The map is unavailable.', '地图暂不可用。', '地圖暫時無法使用。'),
    incomplete: t(
      'Some history is unavailable. The map shows verified visits.',
      '部分历史不可用，地图只显示已验证的访问。',
      '部分歷史無法取得，地圖只顯示已驗證的造訪。',
    ),
    graphLimit: t('This map level exceeds the display limit.', '此地图层级超出显示上限。', '此地圖層級超出顯示上限。'),
    visited: t('Visited passage', '已访问的段落', '已造訪的段落'),
    ending: t('Ending reached', '已达成结局', '已達成結局'),
    choice: t('Choice', '选项', '選項'),
    chapter: t('Passage', '段落', '段落'),
    group: t('Group', '分组', '分組'),
    section: t('Section', '分区', '分區'),
    language: t('Reading language', '阅读语言', '閱讀語言'),
    close: t('Close map', '关闭地图', '關閉地圖'),
  };
}

export type NarrataReaderCopy = ReturnType<typeof narrataReaderCopy>;
