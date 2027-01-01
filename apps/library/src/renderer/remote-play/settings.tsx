import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useRef, useState } from 'react';
import { WindowPair, localPreview, codeLimit, type Panel, type Role } from './pair';
import { useGameText } from '../game-text';
import { WindowCaptureBusy } from '../window-capture';
import { useConnection } from '../library-mode';

function Code({ text, host }: { text: string; host: boolean }) {
  const t = useGameText();
  const label = host ? t('Invitation', '邀请', '邀請') : t('Reply', '回复', '回覆');
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, report] = useState<'copied' | 'manual'>();
  return (
    <div className="grid gap-2">
      <label>
        {label}
        <Textarea
          ref={field}
          aria-label={label}
          readOnly
          value={text}
          className="mt-1 max-h-24 font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              report('copied');
            } catch {
              field.current?.focus();
              field.current?.select();
              report('manual');
            }
          }}
        >
          {host ? t('Copy invitation', '复制邀请', '複製邀請') : t('Copy reply', '复制回复', '複製回覆')}
        </Button>
        <span role="status">
          {status === 'copied'
            ? t('Copied', '已复制', '已複製')
            : status === 'manual'
              ? t('Copy the selected text manually.', '请手动复制选中的文字。', '請手動複製選取的文字。')
              : null}
        </span>
      </div>
    </div>
  );
}

function failed(role: Role, error: unknown): Panel['message'] {
  if (error instanceof WindowCaptureBusy)
    return error.active === 'clips'
      ? (t) =>
          t(
            'Stop or cancel the local recording in Clips before sharing.',
            '请先在游戏的「片段」中停止或取消本地录制，再开始共享。',
            '請先在遊戲的「片段」中停止或取消本機錄製，再開始分享。',
          )
      : (t) => t('Finish the other window share first.', '请先结束另一个窗口的共享。', '請先結束另一個視窗的分享。');
  if (role === 'guest')
    return (t) =>
      t(
        'Cannot join. Ask the host for a fresh invitation and use the same local network.',
        '无法加入。请确认与主机处于同一局域网，并让对方重新邀请。',
        '無法加入。請確認與主機位於同一區域網路，並請對方重新邀請。',
      );
  if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'AbortError'))
    return (t) =>
      t(
        'No window shared. Choose a window again and allow capture if prompted.',
        '未共享窗口。请重新选择窗口，并在出现提示时允许捕获。',
        '未分享視窗。請重新選擇視窗，並在出現提示時允許擷取。',
      );
  return (t) =>
    t(
      'Could not start sharing. Check window capture permissions and your local network, then try again.',
      '无法共享。请检查窗口捕获权限和局域网连接后重试。',
      '無法分享。請檢查視窗擷取權限和區域網路連線後重試。',
    );
}

export function usePair<T extends WindowPair>(
  role: Role,
  create: (video: HTMLVideoElement, update: (next: Panel) => void) => T,
  invitation: Panel['message'] = (t) =>
    t(
      'Choose a window and allow capture to preview it. Your guest will see it only after you approve their reply.',
      '选择游戏窗口并允许捕获，即可预览。确认访客回复后，对方才能看到画面。',
      '選擇遊戲視窗並允許擷取，即可預覽。確認訪客回覆後，對方才能看到畫面。',
    ),
) {
  const t = useGameText();
  const host = role === 'host';
  const video = useRef<HTMLVideoElement>(null);
  const pair = useRef<T | null>(null);
  const [panel, setPanel] = useState<Panel>({
    state: 'idle',
    message: host
      ? invitation
      : (t) => t('Ask the host for an invitation.', '请向主机索取邀请。', '請向主機索取邀請。'),
  });
  const [input, edit] = useState('');
  const idle = panel.state === 'idle';
  const live = panel.state === 'live';
  useEffect(
    () => () => {
      pair.current?.close();
      pair.current = null;
    },
    [],
  );

  async function start() {
    if (pair.current || !available()) return;
    setPanel({
      state: 'preparing',
      message: (t) => t('Preparing a direct connection…', '正在准备直连…', '正在準備直接連線…'),
    });
    let current: T | null = null;
    try {
      current = create(video.current!, (next) => {
        if (current !== pair.current) return;
        if (next.state === 'idle') {
          pair.current = null;
          edit('');
        }
        setPanel(next);
      });
      pair.current = current;
      edit('');
      if (host) await current.host();
      else await current.join(input);
    } catch (error) {
      if (current !== pair.current) return;
      current?.close();
      pair.current = null;
      setPanel({
        state: 'idle',
        message: failed(role, error),
      });
    }
  }

  const reply = host && panel.state === 'pairing';
  const exchange = (
    <>
      {panel.code && <Code text={panel.code} host={host} />}
      {((idle && !host) || reply) && (
        <>
          <label>
            {host ? t('Guest reply', '访客回复', '訪客回覆') : t('Host invitation', '主机邀请', '主機邀請')}
            <Textarea
              className="mt-2 max-h-28 font-mono text-xs"
              maxLength={codeLimit}
              value={input}
              onChange={(event) => edit(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <Button
            disabled={!input.trim()}
            className="min-h-11"
            onClick={() => {
              if (!host) return void start();
              const current = pair.current;
              edit('');
              void current
                ?.accept(input)
                .catch(() =>
                  current.close((t) =>
                    t(
                      'The reply is expired or does not match. Invite the guest again.',
                      '回复已过期或不匹配。请重新邀请访客。',
                      '回覆已過期或不相符。請重新邀請訪客。',
                    ),
                  ),
                );
            }}
          >
            {host
              ? t('Approve guest and start', '确认访客并开始共享', '確認訪客並開始分享')
              : t('Create reply', '生成回复', '產生回覆')}
          </Button>
        </>
      )}
    </>
  );
  const stop = !idle && (
    <Button
      variant="outline"
      className="min-h-11"
      onClick={() => {
        edit('');
        pair.current?.close(
          !live
            ? (t) => t('Pairing canceled.', '已取消配对。', '已取消配對。')
            : host
              ? (t) =>
                  t(
                    'Sharing stopped. Your game is still here.',
                    '已停止共享，游戏未受影响。',
                    '已停止分享，遊戲不受影響。',
                  )
              : (t) =>
                  t(
                    'You left the session. Request a fresh invitation to return.',
                    '已退出观看。请向主机索取新邀请后再加入。',
                    '已結束觀看。請向主機索取新邀請後再加入。',
                  ),
        );
      }}
    >
      {live
        ? host
          ? t('Stop sharing', '停止共享', '停止分享')
          : t('Leave session', '退出观看', '結束觀看')
        : t('Cancel pairing', '取消配对', '取消配對')}
    </Button>
  );
  return { host, idle, live, video, panel, pair, exchange, start, stop };
}

function available() {
  return (location.href === 'rezics-library://app/' || localPreview()) && typeof RTCPeerConnection === 'function';
}

function ShareWindow({ role, back }: { role: Role; back: () => void }) {
  const t = useGameText();
  const { host, idle, live, video, panel, exchange, start, stop } = usePair(
    role,
    (element, update) => new WindowPair(role, element, update),
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status">{panel.message(t)}</p>
        {stop}
      </div>
      <video
        ref={video}
        hidden={host ? idle : !live}
        aria-label={
          host
            ? t('Window preview', '窗口预览', '視窗預覽')
            : t('Shared game window', '共享的游戏窗口', '分享的遊戲視窗')
        }
        className="max-h-[52vh] w-full rounded-lg bg-black"
        muted
        autoPlay
        playsInline
        controls={!host}
      />
      {!host && live && (
        <p className="text-muted-foreground">
          {t('Video buffer', '视频缓冲', '影片緩衝')} ·{' '}
          {panel.stats?.video === undefined ? '—' : panel.stats.video + ' ms'} ·{' '}
          {t('Network round trip', '网络往返', '網路來回')} ·{' '}
          {panel.stats?.roundTrip === undefined ? '—' : panel.stats.roundTrip + ' ms'}
        </p>
      )}
      {host && panel.code && (
        <p>
          {t(
            'Check the preview and confirm who sent the reply. They will see everything in this window, including messages and menus.',
            '请核对预览及回复者身份。访客将看到此窗口内的所有内容，包括消息和菜单。',
            '請核對預覽及回覆者身分。訪客會看到此視窗內的所有內容，包括訊息和選單。',
          )}
        </p>
      )}
      {exchange}
      {idle && (
        <div className="flex flex-wrap gap-2">
          {host && (
            <Button onClick={() => void start()}>{t('Choose game window', '选择游戏窗口', '選擇遊戲視窗')}</Button>
          )}
          <Button variant="outline" onClick={back}>
            {t('Back', '返回', '返回')}
          </Button>
        </div>
      )}
    </div>
  );
}

export function RemotePlaySettings() {
  const t = useGameText();
  const [role, choose] = useState<Role>();
  const connected = useConnection();
  return (
    <section
      className="grid min-w-0 max-w-3xl gap-3 border-y py-4 text-sm"
      aria-label={t('Remote play', '远程游玩', '遠端遊玩')}
    >
      <h2>{t('Remote play · Watch a game', '远程游玩 · 观看游戏', '遠端遊玩 · 觀看遊戲')}</h2>
      <p>
        {t(
          'Share one silent window with one guest on your local network. Only the host can control the game.',
          '在局域网内与一位访客共享一个静音窗口。只有主机能控制游戏。',
          '在區域網路內與一位訪客分享一個靜音視窗。只有主機能操作遊戲。',
        )}
      </p>
      {!connected || !available() ? (
        <p role="status">
          {t(
            'Connect to the local network and open the desktop Library to pair.',
            '请连接局域网，在桌面游戏库中配对。',
            '請連上區域網路，在桌面遊戲庫中配對。',
          )}
        </p>
      ) : !role ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => choose('host')}>
            {t('Host a game', '共享游戏', '分享遊戲')}
          </Button>
          <Button variant="outline" onClick={() => choose('guest')}>
            {t('Watch a game', '观看游戏', '觀看遊戲')}
          </Button>
        </div>
      ) : (
        <>
          <p className="text-muted-foreground">
            {t(
              'Exchange the invitation and reply privately. They contain connection details. Pair within two minutes for a ten-minute session.',
              '请私下交换包含连接信息的邀请和回复。两分钟内完成配对，每次可观看十分钟。',
              '請私下交換含有連線資訊的邀請和回覆。兩分鐘內完成配對，每次可觀看十分鐘。',
            )}
          </p>
          <p>
            {role === 'host' &&
              t(
                'You can focus the game while Library stays visible. ',
                '切换到游戏时，请让游戏库保持可见。',
                '切換到遊戲時，請讓遊戲庫保持可見。',
              )}
            {t(
              'Minimizing or hiding Library or leaving Settings ends the session.',
              '最小化、隐藏游戏库或离开设置都会结束连接。',
              '最小化、隱藏遊戲庫或離開設定都會結束連線。',
            )}
          </p>
          <ShareWindow key={role} role={role} back={() => choose(undefined)} />
        </>
      )}
    </section>
  );
}
