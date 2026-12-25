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
      saved: t('Story progress saved', '故事进度已保存', '故事進度已儲存'),
      memory: t(
        'Progress stays in this preview until you refresh.',
        '进度仅保留在此预览中，刷新后会清除。',
        '進度僅保留在此預覽中，重新整理後會清除。',
      ),
      failed: t(
        'Could not save this step. Reload to return to your last save.',
        '这一步未能保存。请重新加载上次的存档。',
        '無法儲存這一步。請重新載入上次的存檔。',
      ),
      superseded: t(
        'Your progress changed in another tab. Reload to see where you left off.',
        '另一个页面更新了进度。请重新加载最新存档。',
        '另一個頁面更新了進度。請重新載入最新存檔。',
      ),
      reloading: t('Reloading saved progress…', '正在重新加载存档…', '正在重新載入存檔…'),
      online: {
        unknown: t(
          'The connection broke before the save was confirmed. Check it before continuing.',
          '连接中断，无法确认是否保存。请先核实存档。',
          '連線中斷，無法確認是否儲存。請先核實存檔。',
        ),
        verify: t('Retry and verify save', '重试并核实存档', '重試並核實存檔'),
        conflict: t(
          'Your progress changed on another device. Reload to see where you left off.',
          '另一台设备更新了进度。请重新加载最新存档。',
          '另一台裝置更新了進度。請重新載入最新存檔。',
        ),
        quota: t(
          'Storage is full. Your last save is still available.',
          '存储空间已满。上次的存档仍然可用。',
          '儲存空間已滿。上次的存檔仍然可用。',
        ),
        unavailable: t(
          'Could not open your saved progress. Try reloading it.',
          '无法打开存档，请重新加载。',
          '無法開啟存檔，請重新載入。',
        ),
        closed: t(
          'Session closed. Reopen the story to continue.',
          '会话已结束。请重新打开故事。',
          '工作階段已結束。請重新開啟故事。',
        ),
      },
      choices: t('Available choices', '可用选项', '可用選項'),
      previous: t('Previous step', '上一步', '上一步'),
      finished: t('Ending reached', '已达成结局', '已達成結局'),
    },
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
    visits: t('Visited passages', '读过的段落', '讀過的段落'),
    here: t('You are here', '当前', '目前位置'),
    from: t('From', '来自', '來自'),
    close: t('Close', '关闭', '關閉'),
    reopen: t(
      'Choose a passage to return to that moment. Your other paths stay in this list.',
      '选择一个段落，回到当时的故事进度。其他路线会保留在此列表中。',
      '選擇一個段落，回到當時的故事進度。其他路線會保留在此清單中。',
    ),
    tryAnother: t(
      'Go back to try another choice. You can revisit this ending.',
      '返回尝试其他选项，之后仍能重温此结局。',
      '返回嘗試其他選項，之後仍能重溫此結局。',
    ),
    visited: t('Visited passage', '已访问的段落', '已造訪的段落'),
    ending: t('Ending reached', '已达成结局', '已達成結局'),
    choice: t('Choice', '选项', '選項'),
    chapter: t('Passage', '段落', '段落'),
    group: t('Group', '分组', '分組'),
    section: t('Section', '分区', '分區'),
    language: t('Reading language', '阅读语言', '閱讀語言'),
  };
}

export type NarrataReaderCopy = ReturnType<typeof narrataReaderCopy>;
