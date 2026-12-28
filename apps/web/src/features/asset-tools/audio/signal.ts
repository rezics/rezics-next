export type Region = { start: number; end: number };
export type Track = { samples: AudioBuffer; waves: string[]; peak: number; differentPairs: number | undefined };

export function selection(first: number, last: number, duration: number): Region {
  const start = Math.max(0, Math.min(duration, first, last));
  const end = Math.min(duration, Math.max(0, first, last));
  const min = Math.min(duration, 0.001);
  if (end - start >= min) return { start, end };
  const safe = Math.min(start, duration - min);
  return { start: safe, end: safe + min };
}

/** Bin extrema per channel. A single transient remains visible even at the longest time scale. */
export function waveform(samples: Float32Array, left?: Float32Array) {
  const count = Math.min(samples.length, 1200);
  let path = '',
    differentPairs = 0,
    peak = 0;
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * samples.length) / count);
    const end = Math.floor(((i + 1) * samples.length) / count);
    let low = 0,
      high = 0;
    for (let j = start; j < end; j++) {
      const sample = samples[j]!;
      if (!Number.isFinite(sample)) throw new RangeError();
      // Equal bin extrema can hide a difference as small as one decoded sample.
      if (left && sample !== left[j]) differentPairs++;
      if (sample < low) low = sample;
      if (sample > high) high = sample;
    }
    peak = Math.max(peak, Math.abs(low), high);
    const upper = 50 - Math.round(47 * Math.min(1, high)),
      lower = 50 - Math.round(47 * Math.max(-1, low));
    path += 'M' + Math.floor(((i + 0.5) * 1200) / count) + ' ' + upper + 'V' + Math.max(upper + 1, lower);
  }
  return { path, peak, differentPairs: left ? differentPairs : undefined };
}

const frequency = 48_000;

export type Difference = { channel: number; frame: number };

/** Compare decoded channels from frame zero. Playback can detach getChannelData views between turns. */
export async function firstDifferences(a: AudioBuffer, b: AudioBuffer, signal: AbortSignal) {
  signal.throwIfAborted();
  if (a.sampleRate !== frequency || b.sampleRate !== frequency) throw new RangeError();
  if (a.numberOfChannels !== b.numberOfChannels) return 'layout' as const;
  const common = Math.min(a.length, b.length);
  const x = new Float32Array(16_384);
  const y = new Float32Array(x.length);
  const found: Difference[] = [];
  let deadline = performance.now() + 4;
  for (let channel = 0; channel < a.numberOfChannels; channel++) {
    for (let offset = 0; offset < common; offset += x.length) {
      if (performance.now() >= deadline) {
        await new Promise<void>((resume) => window.setTimeout(resume, 0));
        signal.throwIfAborted();
        deadline = performance.now() + 4;
      }
      a.copyFromChannel(x, channel, offset);
      b.copyFromChannel(y, channel, offset);
      // The last copy can leave samples from the previous block beyond the common prefix.
      const count = Math.min(common - offset, x.length);
      let i = 0;
      while (i < count && x[i] === y[i]) i++;
      if (i < count) {
        found.push({ channel, frame: offset + i });
        break;
      }
    }
  }
  return found.sort((left, right) => left.frame - right.frame);
}

// An original four-second glass chime with alternating stereo accents and decaying overtones.
export function chimeChannel(side: number) {
  const data = new Float32Array(4 * frequency);
  const notes = [440, 660, 880, 554, 0, 660, 494, 0];
  for (const [index, hz] of notes.entries()) {
    if (!hz) continue;
    const pan = index % 2 === side ? 0.38 : 0.25;
    const start = (index * frequency) / 2;
    for (let i = 0; i < frequency; i++) {
      const t = i / frequency;
      const phase = 2 * Math.PI * t * hz;
      const tone =
        Math.sin(phase) +
        Math.sin(phase * 2.01) * 0.43 * Math.exp(-4 * t) +
        Math.sin(phase * 4.12) * 0.2 * Math.exp(-10 * t);
      data[start + i] =
        data[start + i]! + pan * tone * Math.min(1, t * 80) * Math.exp(-5 * t) * Math.min(1, (1 - t) * 50);
    }
  }
  return data;
}

function demo(context: OfflineAudioContext) {
  const samples = context.createBuffer(2, 4 * frequency, frequency);
  for (let side = 0; side < 2; side++) samples.copyToChannel(chimeChannel(side), side);
  return samples;
}

function preflight(file: File, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    const url = URL.createObjectURL(file);
    const stop = () => finish(false);
    const timer = window.setTimeout(stop, 15_000);
    function finish(ok: boolean) {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(new Error('Audio metadata unavailable or out of bounds'));
    }
    audio.onloadedmetadata = () => finish(audio.duration > 0 && audio.duration <= 300);
    audio.onerror = stop;
    audio.preload = 'metadata';
    signal.addEventListener('abort', stop, { once: true });
    audio.src = url;
  });
}

/** Reject text playlists before passing a local object URL to the browser media element. */
function audioContainer(bytes: DataView) {
  if (bytes.byteLength < 12) return false;
  const magic = bytes.getUint32(0);
  return (
    (magic === 0x52494646 && bytes.getUint32(8) === 0x57415645) || // WAVE
    magic === 0x4f676753 || // Ogg
    magic === 0x664c6143 || // FLAC
    magic === 0x1a45dfa3 || // WebM
    magic >>> 8 === 0x494433 || // ID3
    magic === 0x41444946 || // AAC ADIF
    magic >>> 21 === 0x7ff || // MPEG / ADTS frame sync
    bytes.getUint32(4) === 0x66747970 // M4A
  );
}

export async function readTrack(file: File | null, signal: AbortSignal): Promise<Track> {
  if (file) {
    if (!file.size || file.size > 32 * 1024 ** 2) throw new RangeError();
    const header = new DataView(await file.slice(0, 12).arrayBuffer());
    if (!audioContainer(header)) throw new Error('Unsupported audio container');
    signal.throwIfAborted();
    await preflight(file, signal);
  }
  signal.throwIfAborted();
  const context = new OfflineAudioContext(2, 1, frequency);
  const bytes = file ? await file.arrayBuffer() : undefined;
  signal.throwIfAborted();
  const samples = bytes ? await context.decodeAudioData(bytes) : demo(context);
  signal.throwIfAborted();
  if (!samples.length || samples.duration > 300 || samples.numberOfChannels > 2) throw new RangeError();
  const left = samples.getChannelData(0);
  const channels = [waveform(left)];
  if (samples.numberOfChannels === 2) channels.push(waveform(samples.getChannelData(1), left));
  return {
    samples,
    waves: channels.map((item) => item.path),
    peak: Math.max(...channels.map((item) => item.peak)),
    differentPairs: channels[1]?.differentPairs,
  };
}
