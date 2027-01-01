import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { useGameText } from './game-text';
import { description, paint, sail } from './stories/remote-play/board';
import { localPreview, type Role } from './remote-play/pair';
import { RemotePlaySettings, usePair } from './remote-play/settings';
import { PlayPair, type Move, type DemoPanel } from './stories/remote-play/pair';

function RemotePlay({ role }: { role: Role }) {
  const t = useGameText();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [board, setBoard] = useState({ x: 1, y: 2, score: 0 });
  const {
    host,
    idle,
    live,
    video,
    panel: status,
    pair,
    exchange,
    start,
    stop,
  } = usePair(
    role,
    (element, update) => new PlayPair(role, element, update, canvas.current!, move),
    (t) => t('Invite one guest to play the demo.', '邀请一位访客试玩。', '邀請一位訪客試玩。'),
  );
  const panel = status as DemoPanel;
  const showBoard = host;
  const showMoves = showBoard || (live && panel.control);
  useEffect(() => {
    if (!showBoard) return;
    const draw = () => {
      paint(board, canvas.current!, t);
      pair.current?.mark(canvas.current!);
    };
    draw();
    const timer = window.setInterval(draw, 180);
    return () => clearInterval(timer);
  }, [board, showBoard, t]);
  function move(direction: Move) {
    setBoard((before) => sail(before, direction));
  }

  return (
    <main className="mx-auto grid max-w-6xl gap-5 p-4 text-sm sm:p-8">
      <header className="space-y-2">
        <p className="font-medium text-muted-foreground">
          {t('REZICS Library · Local experiment', 'REZICS 游戏库 · 本地试验', 'REZICS 遊戲庫 · 本機實驗')}
        </p>
        <h1>{host ? t('Host a game', '主持试玩', '主持試玩') : t('Join a game', '加入试玩', '加入試玩')}</h1>
      </header>
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(20rem,1fr)]">
        <section className="grid min-w-0 gap-3" aria-label={t('Play area', '游戏区域', '遊戲區域')}>
          <canvas
            hidden={!showBoard}
            ref={canvas}
            width={800}
            height={440}
            className="aspect-[20/11] w-full rounded-xl"
            aria-label={description(board, t)}
          />
          <video
            hidden={showBoard || (!host && !live)}
            ref={video}
            muted
            playsInline
            autoPlay
            controls={!host}
            className="aspect-[20/11] w-full rounded-xl bg-black"
            aria-label={
              host ? t('Your selected surface', '当前画面', '目前畫面') : t('Host stream', '主机画面', '主機畫面')
            }
          />
          {!host && !live && (
            <div className="grid aspect-[20/11] place-content-center rounded-xl bg-muted p-6 text-center text-muted-foreground">
              {t('Waiting for the host to approve your reply', '正在等待主机确认回复', '正在等待主機確認回覆')}
            </div>
          )}
          {showMoves && (
            <>
              <p>{t('Guide the boat to the golden beacon.', '将小船驶向金色信标。', '將小船駛向金色信標。')}</p>
              <div className="flex flex-wrap gap-2">
                {(['Left', 'Up', 'Down', 'Right'] as const).map((direction) => (
                  <Button
                    key={direction}
                    className="min-h-11"
                    variant="outline"
                    onClick={() => (host ? move(direction) : pair.current?.send(direction))}
                  >
                    {
                      {
                        Left: t('Left', '向左', '向左'),
                        Right: t('Right', '向右', '向右'),
                        Up: t('Up', '向上', '向上'),
                        Down: t('Down', '向下', '向下'),
                      }[direction]
                    }
                  </Button>
                ))}
              </div>
            </>
          )}
          {showBoard && (
            <span className="sr-only" role="status">
              {description(board, t)}
            </span>
          )}
          {live && !host && (
            <>
              <h2>{t('Receiver timing', '接收端时延', '接收端延遲')}</h2>
              <dl className="flex flex-wrap gap-5">
                {(
                  [
                    [t('Audio buffer', '音频缓冲', '音訊緩衝'), panel.stats?.audio],
                    [t('Video buffer', '视频缓冲', '影片緩衝'), panel.stats?.video],
                    [t('Round trip', '网络往返', '網路來回'), panel.stats?.roundTrip],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd className="text-lg font-semibold tabular-nums">{value === undefined ? '—' : value + ' ms'}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-muted-foreground">
                {t(
                  'Average receive buffer delay per audio sample and video frame. Network round trip is separate. A dash means no measurement yet.',
                  '缓冲值是每个音频样本和视频帧的平均接收延迟。网络往返时间单独显示。横线表示暂无数据。',
                  '緩衝值是每個音訊樣本和影格的平均接收延遲。網路來回時間分開顯示。橫線表示尚無資料。',
                )}
              </p>
            </>
          )}
        </section>
        <section className="grid min-w-0 gap-4">
          <div className="space-y-1">
            <h2>{live ? t('Session', '当前连接', '目前連線') : t('Pair devices', '设备配对', '裝置配對')}</h2>
            <p role="status">{panel.message(t)}</p>
          </div>
          {!localPreview() ? (
            <p>
              {t(
                'Open the local Library preview on each device.',
                '请在两台设备上分别打开本地游戏库预览。',
                '請在兩部裝置上分別開啟本機遊戲庫預覽。',
              )}
            </p>
          ) : (
            <>
              {idle && (
                <p className="text-muted-foreground">
                  {t(
                    'One guest on the same network. Pair within two minutes. Sessions end after ten minutes. Exchange codes privately, as they include connection details.',
                    '仅限同一局域网中的一位访客。请私下交换包含连接信息的配对码。两分钟内完成配对，每次可试玩十分钟。',
                    '僅限同一區域網路的一位訪客。請私下交換含有連線資訊的配對碼。兩分鐘內完成配對，每次可試玩十分鐘。',
                  )}
                </p>
              )}
              {idle && host && (
                <>
                  <Button className="min-h-11" onClick={() => void start()}>
                    {t('Invite to Beacon run', '邀请试玩《追寻信标》', '邀請試玩《追尋信標》')}
                  </Button>
                  <p className="text-muted-foreground">
                    {t(
                      'Share the board and a timing click. You decide when to allow guest moves and timing probes.',
                      '共享游戏画面和计时提示音。你可以随时允许或禁止访客移动小船和测量时延。',
                      '分享遊戲畫面和計時提示音。你可以隨時允許或禁止訪客移動小船和測量延遲。',
                    )}
                  </p>
                </>
              )}
              {exchange}
              {live && host && (
                <Button className="min-h-11" onClick={() => pair.current?.control(!panel.control)}>
                  {panel.control
                    ? t('Revoke guest moves', '收回访客操作权', '收回訪客操作權')
                    : t('Allow guest moves', '允许访客操作', '允許訪客操作')}
                </Button>
              )}
              {live && !host && (
                <>
                  <p>
                    {t(
                      'Use the player controls to hear the demo. The host can grant or revoke guest moves.',
                      '可用播放器控件开启声音。主机可以授予或收回访客操作权。',
                      '可用播放器控制項開啟聲音。主機可以授予或收回訪客操作權。',
                    )}
                  </p>
                  {panel.control && (
                    <>
                      <Button
                        variant="outline"
                        className="min-h-11"
                        disabled={panel.timing === 'running'}
                        onClick={() => void pair.current?.measure()}
                      >
                        {t('Measure response', '测量响应时间', '測量回應時間')}
                      </Button>
                      <p className="text-muted-foreground">
                        {t(
                          'Sends a pulse to the board. Measures until this browser detects the returned click and white marker.',
                          '从发送指令开始计时，分别记录浏览器检测到返回的提示音和白色标记的时间。',
                          '從送出指令開始計時，分別記錄瀏覽器偵測到傳回的提示音和白色標記的時間。',
                        )}
                      </p>
                      <p role="status">
                        {panel.timing === 'running'
                          ? t('Measuring…', '测量中…', '測量中…')
                          : panel.timing === 'failed'
                            ? t(
                                'Wait for playback and try again.',
                                '请等画面开始播放后再试。',
                                '請等畫面開始播放後再試。',
                              )
                            : panel.timing
                              ? [
                                  t('Audio ', '声音 ', '聲音 ') +
                                    (panel.timing.sound === undefined
                                      ? t('unavailable', '暂无数据', '尚無資料')
                                      : panel.timing.sound + ' ms'),
                                  t('Video ', '画面 ', '畫面 ') +
                                    (panel.timing.picture === undefined
                                      ? t('unavailable', '暂无数据', '尚無資料')
                                      : panel.timing.picture + ' ms'),
                                ].join(' · ')
                              : null}
                      </p>
                    </>
                  )}
                </>
              )}
              {stop}
            </>
          )}
        </section>
      </div>
    </main>
  );
}

const meta = {
  title: 'Library/Remote play experiment',
  id: 'library-remote-play',
  component: RemotePlay,
  render: ({ role }) => <RemotePlay key={role} role={role} />,
} satisfies Meta<typeof RemotePlay>;
export default meta;
export const Host: StoryObj<typeof meta> = { args: { role: 'host' } };
export const Guest: StoryObj<typeof meta> = { args: { role: 'guest' } };
export const WindowSharing: StoryObj<typeof meta> = {
  args: { role: 'host' },
  render: () => (
    <div className="mx-auto max-w-4xl p-4">
      <RemotePlaySettings />
    </div>
  ),
};
