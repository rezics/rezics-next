import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import type { GameTransferStatus, LocalTask, TaskHubApi } from '../shared/task-hub';
import { Failure, useAction } from './actions';
import { formatSize } from './file-size';
import { useGameText } from './game-text';

export function GameTransferSettings({ status, api }: { status: GameTransferStatus; api: TaskHubApi }) {
  const t = useGameText();
  const { plan, playing, limitKiB, allowed } = status;
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const hour = (value: number) => String(value).padStart(2, '0') + ':00';
  const hours =
    plan.fromHour === plan.untilHour
      ? t('All day', '全天', '全天')
      : hour(plan.fromHour) + ' – ' + hour(plan.untilHour);
  return (
    <section className="grid min-w-0 gap-1 text-sm">
      <NativeDisclosure label={t('Game download settings', '游戏下载设置', '遊戲下載設定')}>
        <form
          className="grid min-w-0 gap-3 py-3"
          onChange={() => setSaved(false)}
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const number = (key: string) => Number(values.get(key));
            void action.run(async () => {
              await api.setGameTransferPlan({
                limitKiB: number('limit'),
                playingKiB: number('playing'),
                parallel: number('parallel') === 2 ? 2 : 1,
                fromHour: number('from'),
                untilHour: number('until'),
              });
              setSaved(true);
            });
          }}
        >
          <div key={JSON.stringify(plan)} className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <label>
              {t('Limit (KiB/s)', '限速 (KiB/s)', '速度上限 (KiB/s)')}
              <Input type="number" min={0} required name="limit" defaultValue={plan.limitKiB} />
            </label>
            <label>
              {t('In game (KiB/s)', '游戏中 (KiB/s)', '遊戲中 (KiB/s)')}
              <Input type="number" min={0} required name="playing" defaultValue={plan.playingKiB} />
            </label>
            <label>
              {t('Concurrent games', '并行下载数', '同時下載數')}
              <Input type="number" min={1} max={2} required name="parallel" defaultValue={plan.parallel} />
            </label>
            <label>
              {t('Start hour (0–23)', '开始时间 (0–23 时)', '開始時間 (0–23 時)')}
              <Input type="number" min={0} max={23} required name="from" defaultValue={plan.fromHour} />
            </label>
            <label>
              {t('End hour (0–23)', '结束时间 (0–23 时)', '結束時間 (0–23 時)')}
              <Input type="number" min={0} max={23} required name="until" defaultValue={plan.untilHour} />
            </label>
          </div>
          <p className="muted">
            {t(
              'Zero adds no speed limit. In game, the lower active limit applies. Hours use local time and can cross midnight. Equal hours allow downloads all day. After a restart, review interrupted games again.',
              '速度填 0 表示不额外限速，游戏中采用较低的有效限速。时段按本地时间，可跨午夜。起止相同表示全天。重启后请重新确认中断的游戏。',
              '速度填 0 表示不額外限速，遊戲中採用較低的有效上限。時段按本機時間，可跨午夜。起訖相同表示全天。重新啟動後請重新確認中斷的遊戲。',
            )}
          </p>
          <Failure error={action.error} />
          <div className="actions">
            <Button type="submit" disabled={action.pending} focusableWhenDisabled size="sm">
              {t('Save settings', '保存设置', '儲存設定')}
            </Button>
            {saved && <span role="status">{t('Settings applied', '已应用设置', '已套用設定')}</span>}
          </div>
        </form>
      </NativeDisclosure>
      <p className="muted tabular-nums" role="status">
        {hours} ·{' '}
        {allowed
          ? limitKiB
            ? formatSize(limitKiB * 1024) + '/s'
            : t('Unlimited', '不限速', '不限速')
          : t('Waiting for download window', '正在等待下载时段', '正在等待下載時段')}
        {playing && ' · ' + t('Playing', '游戏中', '遊戲中')}
      </p>
    </section>
  );
}

export function GameTransferDetails({ task, allowed }: { task: LocalTask; allowed: boolean }) {
  const t = useGameText();
  if (task.issue) {
    const reason = {
      disk: t(
        'Check the destination drive and write access.',
        '请检查目标磁盘和写入权限。',
        '請檢查目的磁碟和寫入權限。',
      ),
      space: t(
        'Free space on the game and download drives.',
        '请释放游戏盘和下载盘上的空间。',
        '請釋放遊戲和下載磁碟上的空間。',
      ),
      verification: t(
        'File verification failed. Check the publisher and review the release again.',
        '文件验证失败，请检查发布者并重新核对版本。',
        '檔案驗證失敗，請檢查發行者並重新核對版本。',
      ),
      network: t('Check connectivity and try the download again.', '请检查网络后重新下载。', '請檢查網路後重新下載。'),
      review: t(
        'Check the exact release and its current availability.',
        '请确认该版本是否仍可用。',
        '請確認該版本是否仍可用。',
      ),
    };
    return <p className="text-sm">{reason[task.issue]}</p>;
  }
  if (!allowed && (task.state === 'queued' || task.livePhase === 'downloading'))
    return <p className="muted">{t('Waiting for download window', '正在等待下载时段', '正在等待下載時段')}</p>;
  if (!task.livePhase || task.state !== 'running') return null;
  const { networkBytes, bytesPerSecond, etaSeconds } = task;
  return (
    <p className="muted tabular-nums">
      {task.livePhase === 'downloading'
        ? task.reusedBytes
          ? t('Transfer', '传输', '傳輸')
          : t('Network', '网络', '網路')
        : t('Disk', '磁盘', '磁碟')}
      {networkBytes !== undefined && ' · ' + formatSize(networkBytes) + ' ' + t('received', '已接收', '已接收')}
      {!!task.reusedBytes && ' · ' + formatSize(task.reusedBytes) + ' ' + t('reused', '已复用', '已重用')}
      {!!bytesPerSecond && ' · ' + formatSize(bytesPerSecond) + '/s'}
      {!!etaSeconds &&
        ' · ' +
          (etaSeconds >= 60
            ? Math.ceil(etaSeconds / 60) + t(' min left', ' 分钟剩余', ' 分鐘剩餘')
            : etaSeconds + t(' sec left', ' 秒剩余', ' 秒剩餘'))}
    </p>
  );
}
