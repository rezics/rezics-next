import type { VideoTrack } from '@rezics/definitions/video';
import { Reader, requireMedia, VideoVerificationError } from './binary.ts';
import { dimensions } from './init.ts';

function timestamp(value: string) {
  const time = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  requireMedia(time, 'Invalid WebVTT timestamp');
  return ((Number(time[1] ?? 0) * 60 + Number(time[2])) * 60 + Number(time[3])) * 1000 + Number(time[4]);
}

// These are local HTML text tracks. Reject playlist timestamp mappings and
// style or region blocks, which are outside this caption profile.
export function captionEnd(bytes: Uint8Array, durationMs: number) {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  } catch {
    throw new VideoVerificationError('Expected UTF-8 WebVTT');
  }
  requireMedia(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text), 'Invalid WebVTT control character');
  const header = text.indexOf('\n\n');
  const line = text.slice(0, header);
  requireMedia(
    header >= 6 && header <= 1024 && /^WEBVTT(?:[ \t][^\n]*)?$/.test(line) && !line.includes('-->'),
    'Invalid WebVTT header',
  );
  let position = header + 2;
  let previous = 0;
  let last = 0;
  let cues = 0;
  while (position < text.length) {
    if (text[position] === '\n') {
      position++;
      continue;
    }
    const end = text.indexOf('\n\n', position);
    const block = text.slice(position, end < 0 ? text.length : end);
    position += block.length + 2;
    requireMedia(block.length <= 65536, 'Oversized WebVTT block');
    if (/^NOTE(?:[ \t\n]|$)/.test(block)) continue;
    requireMedia(++cues <= 32768, 'Too many WebVTT cues');
    const lines = block.split('\n');
    const index = lines[0]!.includes('-->') ? 0 : 1;
    const timing = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+[^\n]*)?$/.exec(lines[index] ?? '');
    const body = lines
      .slice(index + 1)
      .join('\n')
      .trim();
    requireMedia(
      timing && body && !body.includes('-->') && !/^(?:STYLE|REGION)[ \t]*$/.test(lines[0]!),
      'Invalid WebVTT cue',
    );
    const start = timestamp(timing[1]!);
    const stop = timestamp(timing[2]!);
    requireMedia(start >= previous && start < stop && stop <= durationMs, 'WebVTT cue outside timeline');
    previous = start;
    last = Math.max(last, stop);
  }
  requireMedia(last > 0, 'Empty WebVTT file');
  return last;
}

// Walk every JPEG marker, including byte stuffing and restart markers inside
// the scan. The final end-of-image marker must also end the frozen object.
export function checkImage(bytes: Uint8Array, track: VideoTrack) {
  const file = new Reader(bytes);
  requireMedia(file.u16() === 0xffd8, 'Expected JPEG');
  let components = 0;
  let quantization = false;
  let huffman = false;
  let scans = 0;
  for (let markers = 0; markers < 512; markers++) {
    requireMedia(file.u8() === 0xff, 'Expected JPEG marker');
    let marker = file.u8();
    while (marker === 0xff) marker = file.u8();
    if (marker === 0xd9) {
      requireMedia(scans > 0, 'Missing JPEG scan');
      file.done();
      return;
    }
    const data = file.take(file.u16() - 2);
    if (marker === 0xc0 || marker === 0xc2) {
      requireMedia(!components && data.u8() === 8, 'Unsupported JPEG frame');
      const height = data.u16();
      dimensions(track, data.u16(), height);
      components = data.u8();
      requireMedia((components === 1 || components === 3) && data.left === 3 * components, 'Invalid JPEG components');
    } else if (marker === 0xdb) {
      requireMedia(data.left >= 65, 'Missing JPEG quantization table');
      quantization = true;
    } else if (marker === 0xc4) {
      requireMedia(data.left >= 18, 'Missing JPEG Huffman table');
      huffman = true;
    } else if (marker === 0xda) {
      const count = data.u8();
      requireMedia(
        huffman && quantization && count && count <= components && data.left === 2 * count + 3,
        'Invalid JPEG scan',
      );
      const start = file.offset;
      while (file.left) {
        const next = bytes.indexOf(0xff, file.offset);
        requireMedia(next >= 0, 'Truncated JPEG scan');
        file.skip(next - file.offset);
        const code = bytes[next + 1]!;
        if (code !== 0 && !(code >= 0xd0 && code <= 0xd7)) break;
        file.skip(2);
      }
      requireMedia(file.offset > start, 'Empty JPEG scan');
      scans++;
    } else {
      requireMedia(marker === 0xdd || marker === 0xfe || (marker >= 0xe0 && marker <= 0xef), 'Unsupported JPEG marker');
    }
  }
  throw new VideoVerificationError('Too many JPEG markers');
}
