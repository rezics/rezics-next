import { VideoCaptionError, videoCaptionEnd, type VideoTrack } from '@rezics/definitions/video';
import { Reader, requireMedia, VideoVerificationError } from './binary.ts';
import { dimensions } from './init.ts';

export function captionEnd(bytes: Uint8Array, durationMs: number) {
  try {
    return videoCaptionEnd(bytes, durationMs);
  } catch (error) {
    if (error instanceof VideoCaptionError) throw new VideoVerificationError(error.message);
    throw error;
  }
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
