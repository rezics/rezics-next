import type { InstallationIssue } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { FileWarning } from 'lucide-react';
import { useState } from 'react';
import type { DesktopApi } from '../../../shared/desktop';
import { ConfirmAction } from '../../confirm-action';
import { useGameText } from '../../game-text';

export function InstallationIssues({
  api,
  issues,
  refresh,
}: {
  api: Pick<DesktopApi, 'restoreInstallationRecord'>;
  issues: InstallationIssue[];
  refresh(): void;
}) {
  const t = useGameText();
  const [page, setPage] = useState(0);
  const start = Math.min(page, Math.floor((issues.length - 1) / 5)) * 5;
  return (
    <section className="mb-4 grid gap-2 rounded-md border bg-muted/40 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto">
          <FileWarning className="mr-1 inline size-4" aria-hidden />
          {t('Installation records need attention', '安装记录需要处理', '安裝紀錄需要處理')} ({issues.length})
        </h2>
        <Button size="sm" variant="outline" onClick={refresh}>
          {t('Recheck', '重新检查', '重新檢查')}
        </Button>
      </div>
      <p className="muted">
        {t(
          'Other games are available. Recovery only replaces installation details.',
          '其他游戏仍可使用。恢复只会替换安装信息。',
          '其他遊戲仍可使用。復原只會替換安裝資訊。',
        )}
      </p>
      <ul className="grid divide-y">
        {issues.slice(start, start + 5).map(({ id, reason, recovery }) => (
          <li key={id} className="flex min-w-0 flex-wrap items-center gap-2 py-1">
            <div className="mr-auto min-w-0 wrap-anywhere">
              <strong>
                <bdi>{recovery?.name ?? id}</bdi>
              </strong>
              <p className="muted">
                {recovery && <>{id} · </>}
                {reason === 'missing'
                  ? t('Missing record', '记录缺失', '紀錄遺失')
                  : reason === 'invalid'
                    ? t('Damaged record', '记录损坏', '紀錄損毀')
                    : t('Unreadable record', '记录无法读取', '無法讀取紀錄')}
              </p>
            </div>
            {recovery ? (
              <ConfirmAction
                label={t('Recover record', '恢复记录', '復原紀錄')}
                title={
                  t('Recover installation details for ', '恢复安装信息 · ', '復原安裝資訊 · ') + recovery.name + '?'
                }
                description={
                  t('Restore the saved local record for ', '使用本机备份恢复记录 · ', '使用本機備份復原紀錄 · ') +
                  id +
                  t(
                    '. The original file, games, saves and collections are kept.',
                    '。保留原文件、游戏、存档和收藏集。',
                    '。保留原始檔案、遊戲、存檔和收藏集。',
                  )
                }
                confirm={async () => {
                  await api.restoreInstallationRecord(id, recovery.revision);
                  refresh();
                }}
              />
            ) : (
              <p className="muted wrap-anywhere">
                {t(
                  'Restore instance.json from your backup and recheck.',
                  '请从备份还原 instance.json 后重新检查。',
                  '請從備份還原 instance.json 後重新檢查。',
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
      {issues.length > 5 && (
        <div className="actions">
          <Button size="sm" disabled={!start} onClick={() => setPage(start / 5 - 1)}>
            {t('Previous', '上一页', '上一頁')}
          </Button>
          <Button size="sm" disabled={start + 5 >= issues.length} onClick={() => setPage(start / 5 + 1)}>
            {t('Next', '下一页', '下一頁')}
          </Button>
        </div>
      )}
    </section>
  );
}
