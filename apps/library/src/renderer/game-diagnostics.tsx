import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Switch } from '@rezics/ui/shadcn/switch';
import { useCallback, useId } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, useAction, useRemote } from './actions';
import { useGameText } from './game-text';

export function GameDiagnosticsSettings({
  api,
  accountId,
}: {
  api: Pick<DesktopApi, 'readGameDiagnostics' | 'setGameDiagnostics'>;
  accountId: string;
}) {
  const t = useGameText();
  const id = useId();
  const read = useRemote(useCallback(() => api.readGameDiagnostics(accountId), [api, accountId]));
  const change = useAction();
  const state = read.data;
  return (
    <section className="grid min-w-0 max-w-3xl gap-3 border-b py-4 text-sm" aria-labelledby={id + '-title'}>
      <h2 id={id + '-title'}>{t('Game diagnostics', '游戏诊断', '遊戲診斷')}</h2>
      <Field orientation="horizontal" className="justify-between">
        <FieldLabel htmlFor={id}>
          {t(
            'Share diagnostics for this account on this device',
            '在此设备上共享此账号的诊断数据',
            '在此裝置上分享此帳號的診斷資料',
          )}
        </FieldLabel>
        <Switch
          id={id}
          aria-describedby={id + '-details'}
          checked={state?.enabled ?? false}
          disabled={!state || read.pending || change.pending || (!state.enabled && (!state.online || !state.permitted))}
          onCheckedChange={(enabled) =>
            void change.run(async () => read.accept(await api.setGameDiagnostics(accountId, enabled)))
          }
        />
      </Field>
      <div id={id + '-details'} className="grid gap-2 text-muted-foreground">
        <p>
          {t(
            'REZICS receives package and build IDs, operating system, CPU architecture, UTC date and outcomes for build views, downloads, verification, launches and repairs, including retries and errors.',
            'REZICS 会收到游戏软件包和构建版本的标识、操作系统、处理器架构、UTC 日期，以及查看版本、下载、验证、启动和修复的结果，包括重试和错误。',
            'REZICS 會收到遊戲套件與組建的識別碼、作業系統、處理器架構、UTC 日期，以及檢視版本、下載、驗證、啟動與修復的結果，包含重試與錯誤。',
          )}
        </p>
        <p>
          {t(
            'REZICS uses your account to count each stage once a day per build and platform. Studio analysts see only totals from at least five accounts.',
            'REZICS 按账号统计每个构建版本和平台的各个阶段，每天各计一次。工作室分析人员只能查看至少五个账号的汇总数据。',
            'REZICS 依帳號統計每個組建與平台的各個階段，每天各計一次。工作室分析人員只能查看至少五個帳號的統計資料。',
          )}
        </p>
        <p>
          {t(
            'Reports exclude saves, file paths, logs and play time. Only new activity is shared. Turn this off at any time.',
            '报告不含存档、文件路径、日志或游玩时长。只共享开启后的新活动，随时可以关闭。',
            '報告不含存檔、檔案路徑、記錄或遊玩時間。只分享開啟後的新活動，隨時可以關閉。',
          )}
        </p>
      </div>
      {state && !state.online ? (
        <p role="status">
          {t('Offline. Reporting is paused.', '当前离线，已暂停发送。', '目前離線，已暫停傳送。')}
        </p>
      ) : state && !state.permitted ? (
        <p role="status">
          {t(
            'Nothing is sent. To allow diagnostics, choose Manage device → Switch account or permissions. This revokes current access. When signing in again, select game diagnostics under Collections, saves and more. Sharing also requires this switch.',
            '当前不会发送数据。如需允许游戏诊断，请选择“管理设备 → 切换账号或更改权限”。这将撤销当前授权。重新登录时，在“收藏、存档等”中勾选游戏诊断权限。发送数据还需要开启此开关。',
            '目前不會傳送資料。若要允許遊戲診斷，請選擇「管理裝置 → 切換帳號或變更權限」。這會撤銷目前的授權。重新登入時，在「收藏、存檔等」中勾選遊戲診斷權限。傳送資料也必須開啟此開關。',
          )}
        </p>
      ) : null}
      {read.error && (
        <Failure
          error={t('Could not read this device setting.', '无法读取此设备设置。', '無法讀取此裝置設定。')}
          retry={read.reload}
        />
      )}
      {change.error && (
        <Failure
          error={t(
            'Could not save this choice. Check the current account and local profile, then try again.',
            '无法保存此选择。请检查当前账号和本地配置后重试。',
            '無法儲存此選擇。請檢查目前帳號與本機設定後再試一次。',
          )}
        />
      )}
    </section>
  );
}
