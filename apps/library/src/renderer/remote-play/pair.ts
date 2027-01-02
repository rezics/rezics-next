import type { GameText } from '../game-text';
import { requestVideoWindow } from '../window-capture';

export type Role = 'host' | 'guest';
export type Stats = { audio?: number; video?: number; roundTrip?: number };
export type Panel = {
  state: 'idle' | 'preparing' | 'pairing' | 'connecting' | 'live';
  message: (t: GameText) => string;
  code?: string;
  stats?: Stats;
};

export const codeLimit = 32768;
const pairLimit = 120000;
const playLimit = 600000;

export function localPreview() {
  return window.isSecureContext && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

function localCandidate(line: string) {
  const candidate = new RTCIceCandidate({ candidate: line.slice(2), sdpMid: '0' });
  const address = candidate.address;
  if (candidate.type !== 'host' || !address) return false;
  return (
    /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|169\.254\.)[0-9.]+$/u.test(address) ||
    /^(?:[a-z0-9-]+\.local|::1|f[cd][0-9a-f]{2}:[0-9a-f:]*|fe80:[0-9a-f:]+)$/iu.test(address)
  );
}

function readCode(code: string, type: 'offer' | 'answer', expected: string) {
  if (code.length > codeLimit) throw Error();
  const { id, surface, expires, description } = JSON.parse(code);
  if (
    typeof id !== 'string' ||
    id.length !== 36 ||
    surface !== expected ||
    !Number.isSafeInteger(expires) ||
    expires < Date.now() ||
    expires > Date.now() + pairLimit ||
    description?.type !== type ||
    typeof description.sdp !== 'string'
  )
    throw Error();
  const lines: string[] = description.sdp.split(/\r?\n/u);
  const media = lines.filter((line) => line.startsWith('m='));
  if (
    media.length !== (expected === 'window' ? 2 : 3) ||
    (expected === 'window' && media.some((line) => line.startsWith('m=audio '))) ||
    !media.some((line) => line.startsWith('m=video ')) ||
    !media.some((line) => line.startsWith('m=application ')) ||
    !lines.some((line) => line.startsWith('a=candidate:')) ||
    lines.some((line) => line.startsWith('a=candidate:') && !localCandidate(line))
  )
    throw Error();
  return { id, surface, expires, description: { type, sdp: description.sdp as string } };
}

// Mean time spent by each received sample or frame in the browser jitter buffer.
// Never substitute network RTT or an assumed frame rate for missing media timings.
function measurements(report: RTCStatsReport): Stats {
  const values: Stats = {};
  report.forEach((row) => {
    if (row.type === 'inbound-rtp' && row.jitterBufferEmittedCount > 0 && Number.isFinite(row.jitterBufferDelay)) {
      const ms = Math.round((1000 * row.jitterBufferDelay) / row.jitterBufferEmittedCount);
      if (row.kind === 'audio') values.audio = ms;
      if (row.kind === 'video') values.video = ms;
    }
    if (row.type === 'candidate-pair' && row.nominated && Number.isFinite(row.currentRoundTripTime)) {
      values.roundTrip = Math.round(row.currentRoundTripTime * 1000);
    }
  });
  return values;
}

function stop(stream?: MediaStream) {
  stream?.getTracks().forEach((track) => track.stop());
}

export class WindowPair {
  protected readonly surface: string = 'window';
  private readonly peer = new RTCPeerConnection({ iceServers: [] });
  protected readonly moves = this.peer.createDataChannel('session', { negotiated: true, id: 0 });
  protected readonly incoming = new MediaStream();
  protected readonly lifetime = new AbortController();
  private readonly deadline = Date.now() + pairLimit;
  private timer = window.setTimeout(
    () =>
      this.close((t) =>
        t('Pairing expired. Start a new invitation.', '配对已超时，请重新发出邀请。', '配對已逾時，請重新發出邀請。'),
      ),
    pairLimit,
  );
  private sampling = 0;
  private source: MediaStream | undefined;
  private id = crypto.randomUUID();
  protected stats: Stats | undefined;
  protected closed = false;
  private accepting = false;
  constructor(
    protected role: Role,
    protected video: HTMLVideoElement,
    protected update: (next: Panel) => void,
  ) {
    this.peer.ontrack = ({ track }) => {
      if (this.closed || role !== 'guest' || (this.surface === 'window' && track.kind !== 'video')) return track.stop();
      this.incoming.addTrack(track);
      this.video.srcObject = this.incoming;
      track.onmute = track.onunmute = () => this.live();
      track.onended = () =>
        this.close((t) =>
          t(
            'The host stopped sharing. Ask for a new invitation.',
            '主机已停止共享。请让对方重新邀请。',
            '主機已停止分享。請對方重新邀請。',
          ),
        );
    };
    this.moves.onopen = () => {
      if (this.closed) return;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(
        () =>
          this.close((t) =>
            t(
              'The ten-minute session ended. Pair again to continue.',
              '已到十分钟时限。请重新配对后继续。',
              '已達十分鐘時限。請重新配對後繼續。',
            ),
          ),
        playLimit,
      );
      this.live();
      if (role === 'guest')
        this.sampling = window.setInterval(() => {
          void this.peer
            .getStats()
            .then((report) => this.live(measurements(report)))
            .catch(() => {});
        }, 1000);
    };
    const lost = () =>
      this.close((t) =>
        t(
          'Disconnected. The game stays on the host. Pair again to continue.',
          '连接已断开，主机上的游戏未受影响。请重新配对后继续。',
          '連線中斷，主機上的遊戲不受影響。請重新配對後繼續。',
        ),
      );
    this.moves.onclose = lost;
    this.moves.onerror = lost;
    this.peer.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(this.peer.connectionState)) lost();
    };
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && this.surface === 'window')
          this.close((t) =>
            t(
              'Library was hidden. Pair again to continue.',
              '游戏库已隐藏，连接已结束。请重新配对。',
              '遊戲庫已隱藏，連線已結束。請重新配對。',
            ),
          );
      },
      { signal: this.lifetime.signal },
    );
    window.addEventListener('pagehide', lost, { once: true, signal: this.lifetime.signal });
  }

  protected live(stats?: Stats) {
    if (this.closed || this.moves.readyState !== 'open') return;
    if (stats) this.stats = stats;
    const host = this.role === 'host';
    const track = (host ? this.source : this.incoming)?.getVideoTracks()[0];
    this.update({
      state: 'live',
      message: track?.muted
        ? (t) =>
            host
              ? t(
                  'Video paused. Restore the game window or stop sharing.',
                  '画面已暂停。请还原游戏窗口或停止共享。',
                  '畫面已暫停。請還原遊戲視窗或停止分享。',
                )
              : t(
                  'Waiting for the host’s video. Only the host can play.',
                  '正在等待主机画面。只有主机能操作游戏。',
                  '正在等待主機畫面。只有主機能操作遊戲。',
                )
        : (t) =>
            host
              ? t(
                  'Sharing this window. The guest can only watch.',
                  '正在共享此窗口。访客只能观看。',
                  '正在分享此視窗。訪客只能觀看。',
                )
              : t(
                  'Watching the game. Only the host can play.',
                  '正在观看游戏。只有主机能操作游戏。',
                  '正在觀看遊戲。只有主機能操作遊戲。',
                ),
      ...(this.stats && { stats: this.stats }),
    });
  }

  protected capture() {
    return requestVideoWindow('remote');
  }

  async host() {
    const capture = await this.capture();
    if (this.closed) return stop(capture);
    this.source = capture;
    if (this.surface === 'window') this.video.srcObject = capture;
    for (const track of this.source.getTracks()) {
      track.onmute = track.onunmute = () => this.live();
      track.onended = () =>
        this.close((t) =>
          t(
            'Sharing stopped. The game is still on the host.',
            '共享已停止，游戏仍保留在主机上。',
            '分享已停止，遊戲仍留在主機上。',
          ),
        );
      this.peer.addTransceiver(track, { direction: 'sendonly', streams: [this.source] });
    }
    await this.publish(this.deadline);
  }

  async join(code: string) {
    const invite = readCode(code, 'offer', this.surface);
    this.id = invite.id;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () =>
        this.close((t) =>
          t(
            'Pairing expired. Ask for a new invitation.',
            '配对已超时。请让主机重新邀请。',
            '配對已逾時。請主機重新邀請。',
          ),
        ),
      invite.expires - Date.now(),
    );
    await this.peer.setRemoteDescription(invite.description);
    await this.publish(invite.expires);
  }

  private async publish(expires: number) {
    await this.peer.setLocalDescription();
    if (this.closed) return;
    if (this.peer.iceGatheringState !== 'complete') {
      await new Promise<void>((done) => {
        this.peer.addEventListener(
          'icegatheringstatechange',
          () => {
            if (this.closed) return;
            if (this.peer.iceGatheringState === 'complete') done();
          },
          { signal: this.lifetime.signal },
        );
        this.lifetime.signal.addEventListener('abort', () => done(), { once: true });
      });
    }
    if (this.closed) return;
    const code = JSON.stringify({
      id: this.id,
      surface: this.surface,
      expires,
      description: this.peer.localDescription,
    });
    readCode(code, this.role === 'host' ? 'offer' : 'answer', this.surface);
    this.update({
      state: 'pairing',
      code,
      message:
        this.role === 'host'
          ? (t) =>
              t(
                'Send this invitation privately to one guest. Review their reply before starting.',
                '请私下把邀请发给一位访客，收到回复后再核对并开始。',
                '請私下將邀請傳給一位訪客，收到回覆後再核對並開始。',
              )
          : (t) =>
              t(
                'Send this reply privately to the host. Wait for approval.',
                '请私下将回复发给主机，等待对方确认。',
                '請私下將回覆傳給主機，等待對方確認。',
              ),
    });
  }

  async accept(code: string) {
    if (this.accepting || this.closed || this.role !== 'host') return;
    if (
      this.surface === 'window' &&
      (this.video.videoWidth === 0 ||
        this.source?.getVideoTracks()[0]?.muted ||
        this.video.srcObject !== this.source ||
        document.hidden ||
        !this.source?.active)
    ) {
      return this.close((t) =>
        t(
          'The window preview is unavailable. Choose the game window again.',
          '无法预览窗口。请还原游戏窗口后重新选择。',
          '無法預覽視窗。請還原遊戲視窗後重新選取。',
        ),
      );
    }
    this.accepting = true;
    const reply = readCode(code, 'answer', this.surface);
    if (reply.id !== this.id || reply.expires !== this.deadline || reply.surface !== this.surface) throw Error();
    this.update({
      state: 'connecting',
      message: (t) => t('Connecting to the approved guest…', '正在连接已获准的访客…', '正在連線至已獲准的訪客…'),
    });
    await this.peer.setRemoteDescription(reply.description);
  }

  close(message?: Panel['message']) {
    if (this.closed) return;
    this.closed = true;
    this.lifetime.abort();
    clearTimeout(this.timer);
    clearInterval(this.sampling);
    this.moves.close();
    this.peer.close();
    stop(this.source);
    stop(this.incoming);
    this.video.srcObject = null;
    if (message) this.update({ state: 'idle', message });
  }
}
