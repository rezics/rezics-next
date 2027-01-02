import type { GameStorageAction, GameStorageReview, Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction } from './actions';
import { formatSize } from './file-size';
import { useGameText } from './game-text';

export type StorageApi = Pick<DesktopApi, 'reviewGameStorage' | 'applyGameStorage'>;

export function GameStorage({
  api,
  instance,
  disabled,
  done,
}: {
  api: StorageApi;
  instance: Instance;
  disabled: boolean;
  done: (action: GameStorageAction) => void;
}) {
  const t = useGameText();
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<GameStorageReview>();
  const action = useAction();
  const labels: Record<GameStorageAction, string> = {
    export: t('Copy to another device', '复制到另一台设备', '複製到另一台裝置'),
    move: t('Move game', '移动游戏', '移動遊戲'),
    uninstall: t('Uninstall', '卸载', '解除安裝'),
    unlink: t('Unlink game', '解除关联', '取消連結'),
    cleanup: t('Finish cleanup', '完成清理', '完成清理'),
  };
  const choices: GameStorageAction[] = instance.storageCleanup
    ? ['cleanup']
    : instance.openSource
      ? ['move', 'export', 'uninstall']
      : ['unlink'];
  const close = () => {
    if (!action.pending) {
      setOpen(false);
      setReview(undefined);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())} disablePointerDismissal>
      <Button size="sm" variant="outline" disabled={disabled} onClick={() => setOpen(true)}>
        {instance.storageCleanup ? labels.cleanup : t('Storage', '存储空间', '儲存空間')}
      </Button>
      <DialogContent className="grid max-h-[90dvh] gap-4 overflow-auto wrap-anywhere">
        <DialogTitle>
          {review ? labels[review.action] : t('Game storage', '游戏存储空间', '遊戲儲存空間')} ·{' '}
          <bdi>{instance.name}</bdi>
        </DialogTitle>
        {instance.openSource && (
          <p className="muted">
            <bdi>
              {instance.openSource.version} · {instance.openSource.releaseId}
            </bdi>
          </p>
        )}
        {review ? (
          <div className="grid gap-3 text-sm">
            <p>
              <bdi>{review.source}</bdi>
            </p>
            {review.destination && (
              <p>
                {t('Copy and verify', '复制并验证', '複製並驗證')} · {formatSize(review.copyBytes ?? 0)}
                <br />
                <bdi>{review.destination}</bdi>
              </p>
            )}
            {review.action !== 'export' && (
              <strong>
                {t('Estimated space freed', '预计释放空间', '預計釋放空間')} · {formatSize(review.allocatedBytes)}
              </strong>
            )}
            {review.action === 'move' && (
              <p>
                {t(
                  'The game switches folders after verification. A copy of saves and personal files stays in the original folder.',
                  '验证后游戏才会切换目录。原目录保留存档和个人文件副本。',
                  '驗證後遊戲才會切換資料夾。原資料夾保留存檔和個人檔案副本。',
                )}
              </p>
            )}
            {review.action === 'export' ? (
              <p>
                {t(
                  'Only the verified release files are copied. Saves, personal files and account data stay here. On the other device, review this release and choose the folder inside REZICS Transfers.',
                  '只复制已验证的发行文件，存档、个人文件和账号数据留在本机。请在另一台设备上打开同一版本的安装确认页，选择 REZICS Transfers 内的游戏目录。',
                  '只複製已驗證的發行檔案，存檔、個人檔案和帳號資料留在本機。請在另一台裝置上開啟同一版本的安裝確認頁，選取 REZICS Transfers 內的遊戲資料夾。',
                )}
              </p>
            ) : review.action === 'unlink' ? (
              <p>
                {t(
                  'Remove only this Library shortcut. The external game, its files and all backups stay in place. Relink it in Archived instances.',
                  '仅移除游戏库快捷方式。外部游戏、文件和备份都留在原处，可在归档中重新关联。',
                  '只移除遊戲庫捷徑。外部遊戲、檔案和備份都留在原處，可在封存清單中重新連結。',
                )}
              </p>
            ) : (
              <p>
                {t(
                  'Only unchanged game and recovery files are removed. Saves, backups and modified files are kept. Actual free space depends on disk sharing.',
                  '仅移除未修改的游戏和恢复文件。保留存档、备份及已修改的文件。实际可释放空间取决于磁盘共享情况。',
                  '只移除未修改的遊戲和復原檔案。保留存檔、備份及已修改的檔案。實際可釋放空間取決於磁碟共用情況。',
                )}
              </p>
            )}
            {review.action === 'uninstall' && (
              <p>
                {t(
                  'Reinstall from Archived instances while this release is available.',
                  '此版本仍发布时，可从归档重新安装。',
                  '此版本仍發行時，可從封存清單重新安裝。',
                )}
              </p>
            )}
          </div>
        ) : (
          <p>
            {t(
              'Archive keeps the entire installation and frees no space. Choose an action to review its effect.',
              '归档保留完整安装，不释放空间。选择操作查看影响。',
              '封存保留完整安裝，不釋放空間。選擇操作查看影響。',
            )}
          </p>
        )}
        <Failure error={action.error} />
        {action.pending && (
          <Pending>
            {review
              ? t('Updating storage…', '正在更新存储空间…', '正在更新儲存空間…')
              : t('Checking files…', '正在检查文件…', '正在檢查檔案…')}
          </Pending>
        )}
        <div className="actions">
          <Button disabled={action.pending} variant="outline" onClick={close}>
            {t('Cancel', '取消', '取消')}
          </Button>
          {review ? (
            <Button
              disabled={action.pending}
              variant={review.action === 'uninstall' ? 'destructive' : 'default'}
              onClick={() =>
                void action.run(async () => {
                  try {
                    await api.applyGameStorage(review.revision);
                  } finally {
                    setReview(undefined);
                  }
                  setOpen(false);
                  done(review.action);
                })
              }
            >
              {labels[review.action]}
            </Button>
          ) : (
            choices.map((key) => (
              <Button
                key={key}
                variant="outline"
                disabled={action.pending}
                onClick={() =>
                  void action.run(async () => setReview((await api.reviewGameStorage(instance.id, key)) ?? undefined))
                }
              >
                {labels[key]}
              </Button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
