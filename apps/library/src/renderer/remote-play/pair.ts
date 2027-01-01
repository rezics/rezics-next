export type Role = 'host' | 'guest';
export type Stats = { audio?: number; video?: number; roundTrip?: number };
export type Panel = {
  state: 'idle' | 'preparing' | 'pairing' | 'connecting' | 'live';
  message: string;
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
  private timer = window.setTimeout(() => this.close('Pairing expired. Start a new invitation.'), pairLimit);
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
      track.onended = () => this.close('The host stopped sharing. Ask for a new invitation.');
    };
    this.moves.onopen = () => {
      if (this.closed) return;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(
        () => this.close('The ten-minute session ended. Pair again to continue.'),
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
    const lost = () => this.close('Disconnected. The game stays on the host. Pair again to continue.');
    this.moves.onclose = lost;
    this.moves.onerror = lost;
    this.peer.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(this.peer.connectionState)) lost();
    };
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden && this.surface === 'window') this.close('Library was hidden. Pair again to continue.');
      },
      { signal: this.lifetime.signal },
    );
    window.addEventListener('pagehide', lost, { once: true, signal: this.lifetime.signal });
  }

  protected live(stats?: Stats) {
    if (this.closed || this.moves.readyState !== 'open') return;
    if (stats) this.stats = stats;
    this.update({
      state: 'live',
      message:
        this.role === 'host' ? 'Sharing the selected window · View only' : 'Watching the host’s window · View only',
      ...(this.stats && { stats: this.stats }),
    });
  }

  protected async capture() {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const tracks = stream.getTracks();
    const track = tracks[0];
    const surface = track?.getSettings().displaySurface;
    // Library's native picker only returns a window. Some Electron platforms omit displaySurface.
    if (
      tracks.length !== 1 ||
      track?.kind !== 'video' ||
      (surface !== 'window' && (surface !== undefined || location.protocol !== 'rezics-library:'))
    ) {
      stop(stream);
      throw Error();
    }
    return stream;
  }

  async host() {
    const capture = await this.capture();
    if (this.closed) return stop(capture);
    this.source = capture;
    if (this.surface === 'window') this.video.srcObject = capture;
    for (const track of this.source.getTracks()) {
      track.onended = () => this.close('Sharing stopped. The game is still on the host.');
      this.peer.addTransceiver(track, { direction: 'sendonly', streams: [this.source] });
    }
    await this.publish(this.deadline);
  }

  async join(code: string) {
    const invite = readCode(code, 'offer', this.surface);
    this.id = invite.id;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () => this.close('Pairing expired. Ask for a new invitation.'),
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
          ? 'Send this invitation privately to one guest. Review their reply before starting.'
          : 'Send this reply privately to the host. Wait for approval.',
    });
  }

  async accept(code: string) {
    if (this.accepting || this.closed || this.role !== 'host') return;
    if (
      this.surface === 'window' &&
      (this.video.videoWidth === 0 || this.video.srcObject !== this.source || document.hidden || !this.source?.active)
    ) {
      return this.close('The window preview is unavailable. Choose the game window again.');
    }
    this.accepting = true;
    const reply = readCode(code, 'answer', this.surface);
    if (reply.id !== this.id || reply.expires !== this.deadline || reply.surface !== this.surface) throw Error();
    this.update({ state: 'connecting', message: 'Connecting to the approved guest…' });
    await this.peer.setRemoteDescription(reply.description);
  }

  close(message = '') {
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
