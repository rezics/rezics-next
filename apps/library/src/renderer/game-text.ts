import { useLocale } from '@rezics/ui/locale';

export type GameText = (english: string, simplified: string, traditional: string) => string;

const english: GameText = (text) => text;
const simplified: GameText = (_, text) => text;
const traditional: GameText = (_, __, text) => text;

export function gameText(locale: string): GameText {
  if (!/^zh(?:-|$)/iu.test(locale)) return english;
  return /-Hans(?:-|$)/iu.test(locale)
    ? simplified
    : /-(Hant|TW|HK|MO)(?:-|$)/iu.test(locale)
      ? traditional
      : simplified;
}

export function useGameText() {
  return gameText(useLocale().locale);
}

// Translate known host diagnostics only. Preserve unknown provider and operating-system wording verbatim.
const recovery = new Map<string, [string, string]>([
  [
    'Could not save Overlay settings. Try again.',
    ['无法保存 Overlay 设置，请重试。', '無法儲存 Overlay 設定，請再試一次。'],
  ],
  [
    'Wait for the current Overlay settings to save.',
    ['请等待当前的 Overlay 设置保存完毕。', '請等候目前的 Overlay 設定儲存完畢。'],
  ],
  ['This exact release is no longer published.', ['此版本已下架。', '此版本已下架。']],
  ['That game release is already queued.', ['此版本已在下载队列中。', '此版本已在下載佇列中。']],
  [
    'The release review changed. Review the installation again.',
    ['版本信息已变更，请重新确认安装。', '版本資訊已變更，請重新確認安裝。'],
  ],
  [
    'The catalogue no longer matches the exact release from the Web page.',
    ['目录与网页指定的版本不再一致。', '目錄與網頁指定的版本不再一致。'],
  ],
  [
    'The installed game receipt differs from the exact release from the Web page.',
    ['安装记录与网页指定的版本不同。', '安裝紀錄與網頁指定的版本不同。'],
  ],
  [
    'This release has changed. Choose a build from Open-source games or discard the saved download.',
    [
      '此版本已变更。请在开源游戏中选择版本，或丢弃已保存的下载。',
      '此版本已變更。請在開源遊戲中選擇版本，或捨棄已儲存的下載。',
    ],
  ],
  [
    'The saved game download changed. Review it again before discarding.',
    ['已保存的下载已变更，请重新确认后再丢弃。', '已儲存的下載已變更，請重新確認後再捨棄。'],
  ],
  [
    'The installed game executable is missing or damaged.',
    ['游戏程序缺失或损坏，请修复游戏。', '遊戲程式遺失或損毀，請修復遊戲。'],
  ],
  [
    'Download interrupted. The installed game remains available.',
    ['下载中断，已安装的游戏仍可使用。', '下載中斷，已安裝的遊戲仍可使用。'],
  ],
  [
    'Free more space for the game and its recovery copy, then resume the download.',
    ['请先为游戏及其恢复副本释放空间，再继续下载。', '請先為遊戲及其復原副本釋放空間，再繼續下載。'],
  ],
  ['Choose a folder with more free space.', ['请选择可用空间更大的文件夹。', '請選擇可用空間較大的資料夾。']],
  [
    'Game files changed. Review storage again.',
    ['游戏文件已变更，请重新查看存储空间。', '遊戲檔案已變更，請重新檢視儲存空間。'],
  ],
  [
    'A different file is already present. Move it to a safe folder first.',
    ['目标位置已有不同的文件。请先将它移到安全的文件夹。', '目的地已有不同的檔案。請先將它移到安全的資料夾。'],
  ],
  [
    'Finish storage cleanup before reinstalling.',
    ['请先完成存储清理，再重新安装。', '請先完成儲存空間清理，再重新安裝。'],
  ],
  ['Repair the game before moving it.', ['请先修复游戏再移动。', '請先修復遊戲再移動。']],
  ['Could not read task history.', ['无法读取任务历史。', '無法讀取工作紀錄。']],
]);

export function recoveryMessage(error: string, t: GameText) {
  const copy = recovery.get(error);
  return copy ? t(error, ...copy) : error;
}
