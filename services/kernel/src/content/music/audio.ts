import { createHash } from 'node:crypto';
import { MUSIC_MAX_BYTES, type MusicDraft } from '@rezics/operations/music';
import { invalid } from '../video/model.ts';

function check(condition: unknown): asserts condition {
  if (!condition) invalid('Malformed or unsupported audio');
}

/** Keep only the current transfer part and a partial header/frame. Skipping
 * ancillary chunks and PCM samples still feeds their bytes into the digest. */
class AudioInput {
  private readonly parts: AsyncIterator<Buffer>;
  private readonly hash = createHash('sha256');
  private buffer: Buffer = Buffer.alloc(0);
  private offset = 0;
  remaining: number;
  constructor(parts: AsyncIterable<Buffer>, bytes: number) {
    check(bytes > 0 && bytes <= MUSIC_MAX_BYTES);
    this.parts = parts[Symbol.asyncIterator]();
    this.remaining = bytes;
  }

  get buffered() {
    return this.buffer.length - this.offset;
  }

  async ensure(length: number) {
    check(length <= this.remaining && length <= 4096);
    while (this.buffered < length) {
      const part = await this.parts.next();
      check(!part.done && part.value.length > 0 && part.value.length <= this.remaining - this.buffered);
      this.hash.update(part.value);
      this.buffer = this.buffered ? Buffer.concat([this.buffer.subarray(this.offset), part.value]) : part.value;
      this.offset = 0;
    }
  }

  peek(length: number) {
    check(length <= this.buffered);
    return this.buffer.subarray(this.offset, this.offset + length);
  }

  advance(length: number) {
    check(length <= this.buffered && length >= 0);
    this.offset += length;
    this.remaining -= length;
  }

  async take(length: number) {
    await this.ensure(length);
    const bytes = this.peek(length);
    this.advance(length);
    return bytes;
  }

  async skip(length: number) {
    check(length <= this.remaining);
    while (length > 0) {
      if (!this.buffered) await this.ensure(1);
      const size = Math.min(length, this.buffered);
      this.advance(size);
      length -= size;
    }
  }

  async finish(sha256: string) {
    check(!this.remaining && !this.buffered && (await this.parts.next()).done);
    if (this.hash.digest('hex') !== sha256) invalid('Audio digest does not match the submitted file');
  }
}

function waveFormat(header: Buffer) {
  let encoding = header.readUInt16LE();
  const channels = header.readUInt16LE(2);
  const sampleRate = header.readUInt32LE(4);
  const width = header.readUInt16LE(12);
  const depth = header.readUInt16LE(14);
  if (encoding === 0xfffe) {
    // WAVE_FORMAT_EXTENSIBLE stores PCM or IEEE float in the subtype GUID.
    check(
      header.length === 40 &&
        header.readUInt16LE(16) === 22 &&
        header.subarray(26).toString('hex') === '000000001000800000aa00389b71',
    );
    encoding = header.readUInt16LE(24);
  }
  check(encoding === 1 ? [16, 24, 32].includes(depth) : encoding === 3 && depth === 32);
  check((channels === 1 || channels === 2) && sampleRate >= 8000 && sampleRate <= 192000);
  check(width * 8 === depth * channels && header.readUInt32LE(8) === sampleRate * width);
  return { channels, sampleRate, width };
}

async function wave(input: AudioInput) {
  const riff = await input.take(12);
  check(
    riff.toString('latin1', 0, 4) === 'RIFF' &&
      riff.toString('latin1', 8) === 'WAVE' &&
      riff.readUInt32LE(4) === input.remaining + 4,
  );
  let format: ReturnType<typeof waveFormat> | undefined;
  let samples = 0;
  for (let count = 0; input.remaining; count++) {
    check(count < 4096);
    const chunk = await input.take(8);
    const tag = chunk.toString('latin1', 0, 4),
      length = chunk.readUInt32LE(4);
    check(length + (length % 2) <= input.remaining);
    if (tag === 'fmt ') {
      check(!format && [16, 18, 40].includes(length));
      format = waveFormat(await input.take(length));
    } else {
      if (tag === 'data') {
        check(format && samples === 0 && length > 0 && length % format.width === 0);
        samples = length / format.width;
      }
      await input.skip(length + (length % 2));
    }
  }
  check(format && samples > 0);
  return { sampleRate: format.sampleRate, channels: format.channels, duration: samples / format.sampleRate };
}

const rates = [44100, 48000, 32000];
const mpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

async function leadingTag(input: AudioInput) {
  await input.ensure(3);
  if (input.peek(3).toString('latin1') !== 'ID3') return;
  const tag = await input.take(10);
  check(tag[3]! >= 2 && tag[3]! <= 4 && tag[4] !== 255);
  let length = 0;
  for (const byte of tag.subarray(6)) {
    check(byte < 128);
    length = length * 128 + byte;
  }
  await input.skip(length);
  if (tag[3] === 4 && tag[5]! & 16) check((await input.take(10)).toString('latin1', 0, 3) === '3DI');
}

function gapless(frame: Buffer, high: boolean, mono: boolean, samples: number) {
  const start = 4 + (high ? (mono ? 17 : 32) : mono ? 9 : 17);
  const magic = frame.toString('latin1', start, start + 4);
  if (magic !== 'Xing' && magic !== 'Info') return 0;
  check(frame.length >= start + 8);
  const flags = frame.readUInt32BE(start + 4);
  const encoder = start + 8 + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
  // The seek header occupies its own frame. LAME-style encoders may also
  // record the true encoder delay and end padding in two 12-bit fields.
  if (frame.length < encoder + 24 || !['LAME', 'Lavc', 'Lavf'].includes(frame.toString('latin1', encoder, encoder + 4)))
    return samples;
  const padding = frame.readUIntBE(encoder + 21, 3);
  return samples + (padding >> 12) + (padding & 4095);
}

/** Count actual Layer III frames, including variable bit rates. Never trust a
 * container's duration or scan past an invalid frame looking for another sync. */
async function mp3(input: AudioInput) {
  await leadingTag(input);
  let sampleRate = 0,
    channels = 0,
    samples = 0,
    trim = 0,
    frames = 0;
  while (input.remaining) {
    if (input.buffered < 4) await input.ensure(4);
    const header = input.peek(4);
    if (input.remaining === 128 && header.toString('latin1', 0, 3) === 'TAG') {
      await input.skip(128);
      break;
    }
    const version = (header[1]! >> 3) & 3;
    check(header[0] === 255 && (header[1]! & 0xe6) === 0xe2 && version !== 1 && (header[3]! & 3) !== 2);
    const high = version === 3;
    const bitrate = (high ? mpeg1 : mpeg2)[header[2]! >> 4];
    const base = rates[(header[2]! >> 2) & 3];
    check(bitrate && base);
    const rate = base / (high ? 1 : version === 2 ? 2 : 4);
    const mono = header[3]! >> 6 === 3;
    const size = Math.floor(((high ? 144000 : 72000) * bitrate) / rate) + ((header[2]! >> 1) & 1);
    if (input.buffered < size) await input.ensure(size);
    const count = high ? 1152 : 576;
    if (!frames) {
      channels = mono ? 1 : 2;
      sampleRate = rate;
      trim = gapless(input.peek(size), high, mono, count);
    }
    check(sampleRate === rate && channels === (mono ? 1 : 2));
    input.advance(size);
    samples += count;
    frames++;
  }
  check(frames >= 2 && samples > trim);
  return { sampleRate, channels, duration: (samples - trim) / sampleRate };
}

export async function inspectAudio(
  parts: AsyncIterable<Buffer>,
  draft: Pick<MusicDraft, 'byteCount' | 'sha256' | 'mediaType'>,
) {
  const input = new AudioInput(parts, draft.byteCount);
  const details = await (draft.mediaType === 'audio/wav' ? wave(input) : mp3(input));
  await input.finish(draft.sha256);
  return details;
}
