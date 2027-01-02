import type {
  GameFileCheck,
  GameVerification,
  GameVerificationProgress,
  OpenSourceInstallation,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Progress } from '@rezics/ui/shadcn/progress';
import { FileCheck2, Wrench } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction } from './actions';
import { formatSize } from './file-size';
import { useGameText } from './game-text';
import { openSourceTarget } from './open-source-release-review';

type VerificationApi = Pick<
  DesktopApi,
  'verifyOpenSourceGame' | 'cancelGameVerification' | 'onGameVerificationProgress'
>;

function FileProgress({ value }: { value: GameVerificationProgress | undefined }) {
  const t = useGameText();
  const labels = {
    index: t('Checking the file index…', '正在检查文件索引…', '正在檢查檔案索引…'),
    files: t('Checking installed files…', '正在检查已安装文件…', '正在檢查已安裝檔案…'),
    recovery: t('Checking the recovery copy…', '正在检查恢复副本…', '正在檢查復原副本…'),
  };
  return (
    <>
      <Pending>
        {value
          ? labels[value.phase]
          : t('Waiting to check this installation…', '正在等待检查此安装…', '正在等待檢查此安裝…')}
      </Pending>
      {value?.phase === 'files' && value.total > 0 && (
        <Progress aria-label={labels.files} value={value.checked} max={value.total}>
          <span className="tabular-nums text-sm">
            {value.checked.toLocaleString()} / {value.total.toLocaleString()} · {t('Problems', '问题', '問題')}{' '}
            {value.problems.toLocaleString()}
          </span>
        </Progress>
      )}
      <p className="muted">
        {t(
          'This check works offline. It skips saves and personal files. Large files may take a while.',
          '此检查离线进行，跳过存档和个人文件。检查大文件可能需要一些时间。',
          '這項檢查會離線進行，略過存檔和個人檔案。檢查大型檔案可能需要一些時間。',
        )}
      </p>
    </>
  );
}

function FileResult({ result }: { result: GameVerification }) {
  const t = useGameText();
  const status: Record<GameFileCheck, string> = {
    verified: t('Verified', '验证通过', '驗證通過'),
    missing: t('Missing', '缺失', '遺失'),
    changed: t('Changed', '已更改', '已變更'),
    blocked: t('Blocked', '无法检查', '無法檢查'),
  };
  const next = {
    none: t(
      'All game files and recovery data match the installed release.',
      '所有游戏文件和恢复数据均与已安装版本一致。',
      '所有遊戲檔案和復原資料均與已安裝版本相符。',
    ),
    'repair-local': t(
      'The recovery copy matches. You can review a local repair.',
      '恢复副本验证通过，可查看本地修复选项。',
      '復原副本驗證通過，可檢視本機修復選項。',
    ),
    'repair-online': t(
      'Repair needs the same published build from REZICS. Connect before continuing.',
      '修复需要从 REZICS 获取相同的已发布版本。请先联网。',
      '修復需要從 REZICS 取得相同的已發行版本。請先連線。',
    ),
    'check-access': t(
      'Check drive access and move any links or conflicting folders aside. Verify again before repair.',
      '请检查磁盘访问权限，并移走链接和冲突的文件夹。修复前请重新验证。',
      '請檢查磁碟存取權限，並移開連結和衝突的資料夾。修復前請重新驗證。',
    ),
  };
  const indexFailed = result.index && result.index !== 'verified';
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <p className="font-semibold" role="status">
        {next[result.next]}
      </p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 tabular-nums">
        {result.index && (
          <>
            <dt>{t('File index', '文件索引', '檔案索引')}</dt>
            <dd>{status[result.index]}</dd>
          </>
        )}
        <dt>
          {result.artifact.payload
            ? t('Recovery ZIP', '恢复压缩包', '復原 ZIP 檔')
            : t('Recovery copy', '恢复副本', '復原副本')}
        </dt>
        <dd>{status[result.recovery]}</dd>
        {!indexFailed && (
          <>
            <dt>{t('Installed files checked', '已检查的游戏文件', '已檢查的遊戲檔案')}</dt>
            <dd>{result.checked.toLocaleString()}</dd>
            <dt>{status.missing}</dt>
            <dd>{result.missing.toLocaleString()}</dd>
            <dt>{status.changed}</dt>
            <dd>{result.changed.toLocaleString()}</dd>
            <dt>{status.blocked}</dt>
            <dd>{result.blocked.toLocaleString()}</dd>
          </>
        )}
      </dl>
      {indexFailed && (
        <p>
          {t(
            'The index could not be verified. Installed files were not checked.',
            '无法验证索引，未检查已安装文件。',
            '無法驗證索引，未檢查已安裝檔案。',
          )}
        </p>
      )}
      {result.examples.length > 0 && (
        <section className="grid min-w-0 gap-1">
          <h3 className="font-medium">{t('Examples', '示例', '範例')}</h3>
          <ul className="grid min-w-0 gap-1">
            {result.examples.map(({ path, status: issue }) => (
              <li key={path}>
                {status[issue]} · <bdi className="font-mono text-xs">{path}</bdi>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="muted">
        {openSourceTarget(result.artifact)} · {formatSize(result.artifact.size)}
        <br />
        SHA-256 · <bdi className="font-mono text-xs">{result.artifact.sha256}</bdi>
      </p>
    </div>
  );
}

export function GameFileActions({
  api,
  instanceId,
  installation,
  name,
  disabled,
  repair,
}: {
  api: VerificationApi;
  instanceId: string;
  installation: OpenSourceInstallation;
  name: string;
  disabled: boolean;
  repair: () => void;
}) {
  const t = useGameText();
  const [dialog, show] = useState<'verify' | 'repair'>();
  const [progress, setProgress] = useState<GameVerificationProgress>();
  const [result, setResult] = useState<GameVerification>();
  const attempt = useRef<string | undefined>(undefined);
  const action = useAction();
  const stop = useAction();
  const verifyLabel = t('Verify game files', '验证游戏文件', '驗證遊戲檔案');
  const repairLabel = t('Repair game', '修复游戏', '修復遊戲');
  useEffect(
    () => () => {
      if (attempt.current) void api.cancelGameVerification(attempt.current).catch(() => {});
    },
    [api],
  );

  function verify() {
    setProgress(undefined);
    setResult(undefined);
    show('verify');
    void action.run(async () => {
      const id = crypto.randomUUID();
      const unsubscribe = api.onGameVerificationProgress((event, value) => {
        if (event === id) setProgress(value);
      });
      attempt.current = id;
      try {
        const value = await api.verifyOpenSourceGame(instanceId, id);
        if (!value) return;
        if (
          value.instanceId !== instanceId ||
          value.releaseId !== installation.releaseId ||
          value.packageId !== installation.packageId ||
          value.version !== installation.version
        )
          throw new Error(
            t(
              'The installation changed. Open the game again.',
              '安装已变更，请重新打开游戏详情。',
              '安裝已變更，請重新開啟遊戲詳細資料。',
            ),
          );
        setResult(value);
      } finally {
        attempt.current = undefined;
        unsubscribe();
      }
    });
  }
  function close() {
    if (action.pending) {
      const id = attempt.current;
      if (id) void stop.run(() => api.cancelGameVerification(id));
    } else show(undefined);
  }
  return (
    <>
      <Button variant="outline" disabled={disabled || action.pending} onClick={verify}>
        <FileCheck2 aria-hidden="true" data-icon="inline-start" />
        {verifyLabel}
      </Button>
      <Button
        id="open-source-repair"
        variant="outline"
        disabled={disabled || action.pending}
        onClick={() => show('repair')}
      >
        <Wrench aria-hidden="true" data-icon="inline-start" />
        {repairLabel}
      </Button>
      <Dialog
        open={!!dialog}
        disablePointerDismissal
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent className="grid max-h-[90dvh] gap-4 overflow-auto wrap-anywhere" showCloseButton={false}>
          <DialogTitle>{dialog === 'repair' ? repairLabel : verifyLabel}</DialogTitle>
          <p className="text-sm">
            <strong>
              <bdi>{name}</bdi>
            </strong>{' '}
            · {installation.version}
            <br />
            <bdi>
              {installation.packageId} / {installation.releaseId}
            </bdi>
          </p>
          {dialog === 'repair' ? (
            <>
              <p>
                {t(
                  'Repair replaces publisher files, including any edits. Back up changes you want to keep. Saves and other personal files stay in place.',
                  '修复将替换发行文件，包括个人修改。请先备份要保留的修改。存档和其他个人文件将保留。',
                  '修復將取代發行檔案，包括個人修改。請先備份要保留的修改。存檔和其他個人檔案將保留。',
                )}
              </p>
              <p>
                {t(
                  'Library uses the local recovery copy first. It may contact REZICS and download this exact build again, even in offline mode.',
                  '游戏库会先使用本地恢复副本。即使处于离线模式，也可能会连接 REZICS 并重新下载此版本。',
                  '遊戲庫會先使用本機復原副本。即使處於離線模式，也可能會連線至 REZICS 並重新下載此版本。',
                )}
              </p>
            </>
          ) : action.pending ? (
            <FileProgress value={progress} />
          ) : result ? (
            <FileResult result={result} />
          ) : action.error ? (
            <Failure error={action.error} />
          ) : (
            <p role="status">
              {t(
                'Check cancelled. No game files changed.',
                '检查已取消，未更改任何游戏文件。',
                '已取消檢查，未變更任何遊戲檔案。',
              )}
            </p>
          )}
          <Failure error={stop.error} />
          <div className="actions">
            <Button disabled={stop.pending} variant="outline" onClick={close}>
              {action.pending
                ? t('Cancel check', '取消检查', '取消檢查')
                : dialog === 'repair'
                  ? t('Cancel', '取消', '取消')
                  : t('Close', '关闭', '關閉')}
            </Button>
            {dialog === 'repair' ? (
              <Button
                disabled={disabled}
                onClick={() => {
                  show(undefined);
                  repair();
                }}
              >
                {t('Confirm repair', '确认修复', '確認修復')}
              </Button>
            ) : (
              !action.pending && (
                <>
                  <Button variant="outline" disabled={disabled} onClick={verify}>
                    {t('Verify again', '重新验证', '重新驗證')}
                  </Button>
                  {(result?.next === 'repair-local' || result?.next === 'repair-online') && (
                    <Button disabled={disabled} onClick={() => show('repair')}>
                      {t('Review repair', '查看修复选项', '檢視修復選項')}
                    </Button>
                  )}
                </>
              )
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
