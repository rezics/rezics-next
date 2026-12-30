import { VIDEO_MAX_CAPTION_BYTES } from '@rezics/definitions/video';
import { downloadLocalBlob } from '../../shell/local-download';
import { videoTime } from '../links';

export type Line = { start: number; end: number; text: string };
export type CaptionFormat = 'TXT' | 'SRT' | 'VTT';

// Reuse an available cue list. Loading a disabled track on the player itself would couple the
// transcript to CC controls and make a failed transcript request look like a playback error.
export function readTranscript(video: HTMLVideoElement, url: string, finish: (lines: Line[] | null) => void) {
  const existing = Array.from(video.querySelectorAll('track')).find(
    (node) => node.getAttribute('src') === url && node.readyState === 2 && node.track.cues?.length,
  );
  // CC may be switched off while a long cue list is being read in batches.
  const available = existing?.track.cues;
  const track = existing ?? video.ownerDocument.createElement('track');
  const lines: Line[] = [];
  let batch = 0;
  let index = 0;
  let size = 0;
  const timeout = window.setTimeout(fail, 15000);
  function release() {
    window.clearTimeout(timeout);
    window.clearTimeout(batch);
    track.removeEventListener('load', read);
    track.removeEventListener('error', fail);
    if (!existing) {
      track.track.mode = 'disabled';
      track.remove();
      track.removeAttribute('src');
    }
  }
  function fail() {
    release();
    finish(null);
  }
  function read() {
    const cues = available ?? track.track.cues;
    if (!cues || cues.length > 32768) return fail();
    try {
      const stop = Math.min(index + 512, cues.length);
      for (; index < stop; index++) {
        const cue = cues[index] as VTTCue;
        size += cue.text.length;
        if (size > VIDEO_MAX_CAPTION_BYTES) return fail();
        const text = (/[<&]/.test(cue.text) ? cue.getCueAsHTML().textContent : cue.text)?.trim();
        if (text) lines.push({ start: Math.round(cue.startTime * 1000), end: Math.round(cue.endTime * 1000), text });
      }
    } catch {
      return fail();
    }
    if (index < cues.length) {
      batch = window.setTimeout(read);
      return;
    }
    release();
    finish(lines);
  }
  if (existing) read();
  else {
    const owner = video.ownerDocument.createElement('video');
    owner.preload = 'none';
    track.addEventListener('load', read);
    track.addEventListener('error', fail);
    track.src = url;
    owner.append(track);
    track.track.mode = 'hidden';
  }
  return release;
}

export function lineAt(lines: Line[], time: number) {
  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid]!.start <= time) lo = mid + 1;
    else hi = mid;
  }
  const current = lo - 1;
  return { current, active: current >= 0 && lines[current]!.end > time };
}

export function transcriptText(lines: Line[]) {
  return lines.map((line) => line.text).join('\n');
}

export function downloadTranscript(lines: Line[], format: CaptionFormat, language: string) {
  const vtt = format === 'VTT';
  const clock = (ms: number) => {
    const fraction = ms % 1000;
    const whole = videoTime(ms - fraction);
    return (whole.length === 5 ? '00:' : '') + whole + (vtt ? '.' : ',') + String(fraction).padStart(3, '0');
  };
  const content =
    format === 'TXT'
      ? transcriptText(lines)
      : (vtt ? 'WEBVTT\n\n' : '') +
        lines
          .map(({ start, end, text }, index) => {
            const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
            return (vtt ? '' : index + 1 + '\n') + clock(start) + ' --> ' + clock(end) + '\n' + escaped;
          })
          .join('\n\n');
  const type = format === 'TXT' ? 'text/plain' : vtt ? 'text/vtt' : 'application/x-subrip';
  downloadLocalBlob(
    new Blob([content, '\n'], { type: type + ';charset=utf-8' }),
    'transcript-' + language.replace(/[^a-z0-9-]/gi, '') + '.' + format.toLowerCase(),
  );
}
