import { responseTime, type ResponseTime } from './response';
import { WindowPair, type Panel, type Role, type Stats } from '../../remote-play/pair';

export type Move = 'Left' | 'Right' | 'Up' | 'Down';
export type DemoPanel = Panel & { control?: boolean; timing?: 'running' | 'failed' | ResponseTime };
export class PlayPair extends WindowPair {
  protected override readonly surface = 'board';
  private audio: AudioContext | undefined;
  private allowed = false;
  private lastMove = 0;
  private timing: DemoPanel['timing'];
  private probeAfter = 0;
  private pulseUntil = 0;
  constructor(
    role: Role,
    video: HTMLVideoElement,
    update: (next: DemoPanel) => void,
    private board: HTMLCanvasElement,
    private move: (direction: Move) => void,
  ) {
    super(role, video, update);
    this.moves.onmessage = ({ data }) => {
      if (this.closed) return;
      if (role === 'host') {
        if (!this.allowed || performance.now() - this.lastMove < 80) return;
        if (data === 'pulse' && performance.now() > this.probeAfter && this.board) {
          this.probeAfter = performance.now() + 2500;
          this.pulseUntil = performance.now() + 450;
          this.mark(this.board);
          this.click();
        }
        if (data === 'Up' || data === 'Down' || data === 'Left' || data === 'Right') {
          this.lastMove = performance.now();
          this.move(data);
        }
      } else if (data === 'grant' || data === 'revoke') {
        this.allowed = data === 'grant';
        this.live();
      }
    };
  }
  protected override live(stats?: Stats) {
    if (this.closed || this.moves.readyState !== 'open') return;
    if (stats) this.stats = stats;
    const state: DemoPanel = {
      state: 'live',
      message: this.allowed
        ? (t) => t('Connected · Guest moves enabled', '已连接 · 访客可移动小船', '已連線 · 訪客可移動小船')
        : (t) => t('Connected · Host controls the board', '已连接 · 仅主机可操作', '已連線 · 僅主機可操作'),
      control: this.allowed,
      ...(this.stats && { stats: this.stats }),
      ...(this.timing && { timing: this.timing }),
    };
    this.update(state);
  }
  control(allow: boolean) {
    if (this.closed || this.role !== 'host' || this.moves.readyState !== 'open') return;
    this.allowed = allow;
    this.moves.send(allow ? 'grant' : 'revoke');
    this.live();
  }

  send(direction: Move) {
    if (this.role === 'guest' && this.allowed && this.moves.readyState === 'open' && this.moves.bufferedAmount < 128)
      this.moves.send(direction);
  }

  mark(canvas: HTMLCanvasElement) {
    if (performance.now() >= this.pulseUntil) return;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(358, 12, 84, 34);
  }

  async measure() {
    if (this.role !== 'guest' || !this.allowed || this.moves.readyState !== 'open' || this.timing === 'running') return;
    this.timing = 'running';
    this.live();
    try {
      this.timing = await responseTime(this.video, this.incoming, this.lifetime.signal, () => {
        if (!this.allowed) throw Error();
        this.moves.send('pulse');
      });
    } catch {
      this.timing = 'failed';
    }
    this.live();
  }

  // A short synthetic click travels only on the demo's audio track.
  click() {
    const context = this.audio;
    if (!context || this.closed || !this.output) return;
    const tone = context.createOscillator();
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.04, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.04);
    tone.connect(gain).connect(this.output);
    tone.start();
    tone.stop(context.currentTime + 0.045);
  }
  private output: MediaStreamAudioDestinationNode | undefined;

  protected override async capture() {
    this.audio = new AudioContext();
    this.output = this.audio.createMediaStreamDestination();
    await this.audio.resume();
    const source = this.board.captureStream(24);
    source.addTrack(this.output.stream.getAudioTracks()[0]!);
    return source;
  }
  override close(message?: Panel['message']) {
    if (this.closed) return;
    void this.audio?.close();
    super.close(message);
  }
}
