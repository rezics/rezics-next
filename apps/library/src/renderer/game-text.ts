import { useLocale } from '@rezics/ui/locale';
import { saveMessages } from './save-messages';

import { gameText, type GameText } from '../shared/game-text';
export { gameText, type GameText };

export function useGameText() {
  return gameText(useLocale().locale);
}

// Translate known host diagnostics only. Preserve unknown provider and operating-system wording verbatim.
const recovery = new Map<string, [string, string]>([
  ...saveMessages,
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
  [
    'Game download interrupted. Resume to retry the missing blocks.',
    ['游戏下载中断。继续下载即可重试缺失的数据块。', '遊戲下載中斷。繼續下載即可重試缺少的資料區塊。'],
  ],
  [
    'Reconnect the drive that contains the original game folder before reinstalling.',
    ['请先重新连接原游戏文件夹所在的驱动器，再重新安装。', '請先重新連接原遊戲資料夾所在的磁碟機，再重新安裝。'],
  ],
  [
    'The save destinations changed or the reviewed contents no longer match. Preview this backup again before restoring.',
    [
      '存档位置或已确认的内容已变更。请重新预览此备份再恢复。',
      '存檔位置或已確認的內容已變更。請重新預覽此備份再還原。',
    ],
  ],
  [
    'The Minecraft version warning changed. Preview this backup again.',
    ['Minecraft 版本警告已变更。请重新预览此备份。', 'Minecraft 版本警告已變更。請重新預覽此備份。'],
  ],
  [
    'Preview this backup and confirm the Minecraft version warning before restoring.',
    ['请先预览此备份并确认 Minecraft 版本警告，再恢复存档。', '請先預覽此備份並確認 Minecraft 版本警告，再還原存檔。'],
  ],
  [
    'Preview this backup and confirm the shared save locations before restoring.',
    ['请先预览此备份并确认共享存档位置，再恢复存档。', '請先預覽此備份並確認共用存檔位置，再還原存檔。'],
  ],
  [
    'Preview this backup and choose the save destinations before restoring.',
    ['请先预览此备份并选择存档位置，再恢复存档。', '請先預覽此備份並選擇存檔位置，再還原存檔。'],
  ],
  [
    'Restore failed. Check the current saves before trying again.',
    ['恢复失败。请检查当前存档后再试。', '還原失敗。請檢查目前的存檔後再試。'],
  ],
  ['The selected backup could not be verified.', ['无法验证所选备份。', '無法驗證所選備份。']],
  ['That snapshot has invalid metadata.', ['此备份的元数据无效。', '此備份的中繼資料無效。']],
  ['That snapshot is unavailable.', ['无法使用此备份。', '無法使用此備份。']],
  [
    'This backup is damaged. Your current saves were kept. Choose another backup.',
    ['此备份已损坏。已保留当前存档，请选择其他备份。', '此備份已損壞。已保留目前的存檔，請選擇其他備份。'],
  ],
  [
    'The interrupted save restore could not be verified. Its files were kept.',
    ['无法验证中断的存档恢复操作。相关文件已保留。', '無法驗證中斷的存檔還原作業。相關檔案已保留。'],
  ],
  [
    'A directory changed outside Launcher during the interrupted save restore. Its files were kept.',
    [
      '存档恢复中断期间，有文件夹在启动器外被更改。相关文件已保留。',
      '存檔還原中斷期間，有資料夾在啟動器外被變更。相關檔案已保留。',
    ],
  ],
  [
    'Save contents changed during restore. The journal and remaining files were kept. Preserve all copies before retrying.',
    [
      '恢复过程中存档内容发生变化。已保留操作日志和其余文件。请先保留所有副本再重试。',
      '還原過程中存檔內容發生變化。已保留作業紀錄和其餘檔案。請先保留所有副本再重試。',
    ],
  ],
  ['Close the game before changing its saves.', ['请先关闭游戏再更改存档。', '請先關閉遊戲再變更存檔。']],
  ['Could not read task history.', ['无法读取任务历史。', '無法讀取工作紀錄。']],
]);

export function recoveryMessage(error: string, t: GameText) {
  const copy = recovery.get(error);
  return copy ? t(error, ...copy) : error;
}
