export const VIDEO_MAX_CAPTION_BYTES = 2 * 1024 * 1024;

export class VideoCaptionError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'VideoCaptionError';
  }
}

function requireCaption(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new VideoCaptionError(reason);
}

function timestamp(value: string) {
  const time = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value);
  requireCaption(time, 'Invalid WebVTT timestamp');
  return ((Number(time[1] ?? 0) * 60 + Number(time[2])) * 60 + Number(time[3])) * 1000 + Number(time[4]);
}

// These are local HTML text tracks. Reject playlist timestamp mappings and
// style or region blocks, which are outside this caption profile.
export function videoCaptionEnd(bytes: Uint8Array, durationMs: number) {
  requireCaption(
    bytes.length > 0 && bytes.length <= VIDEO_MAX_CAPTION_BYTES,
    'WebVTT files must be between 1 byte and 2 MiB.',
  );
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  } catch {
    throw new VideoCaptionError('Expected UTF-8 WebVTT');
  }
  requireCaption(!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text), 'Invalid WebVTT control character');
  const header = text.indexOf('\n\n');
  const line = text.slice(0, header);
  requireCaption(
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
    requireCaption(block.length <= 65536, 'Oversized WebVTT block');
    if (/^NOTE(?:[ \t\n]|$)/.test(block)) continue;
    requireCaption(++cues <= 32768, 'Too many WebVTT cues');
    const lines = block.split('\n');
    const index = lines[0]!.includes('-->') ? 0 : 1;
    const timing = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+[^\n]*)?$/.exec(lines[index] ?? '');
    const body = lines
      .slice(index + 1)
      .join('\n')
      .trim();
    requireCaption(
      timing && body && !body.includes('-->') && !/^(?:STYLE|REGION)[ \t]*$/.test(lines[0]!),
      'Invalid WebVTT cue',
    );
    const start = timestamp(timing[1]!);
    const stop = timestamp(timing[2]!);
    requireCaption(start >= previous && start < stop && stop <= durationMs, 'WebVTT cue outside timeline');
    previous = start;
    last = Math.max(last, stop);
  }
  requireCaption(last > 0, 'Empty WebVTT file');
  return last;
}
