import { documentText, fromPlainText } from '@rezics/document';
import { portableWritingLimits } from '../threads/portable-writing';
import { selectedMemoBody } from './memo-selection';

export type ClipPassage = { location: string; text: string; annotation: string };
export type Excerpt = { start: number; end: number; location: string };
export type ReviewedClip = {
  excerpts?: Excerpt[];
  title: string;
  citation: string;
  url: string;
  passages: ClipPassage[];
  selected: Map<ClipPassage, boolean>;
  includeURL: boolean;
  matches?: number;
};

// Decode only the escapes written by web-clipper's literal(). Article Markdown stays inert.
function literal(text: string) {
  return text.replace(/\\([\\`*_\[\]<>~|#!+.\-])/gu, '$1');
}

function indented(text: string) {
  if (!text.trim() || !text.split('\n').every((line) => line.startsWith('    '))) return null;
  return text.replace(/^    /gm, '');
}

function passages(body: string): ClipPassage[] | null {
  if (body.startsWith('## Part ')) {
    const result: ClipPassage[] = [];
    for (const block of body.split(/\n\n(?=## Part )/u)) {
      const [heading, quote, label, note, extra] = block.split('\n\n');
      if (
        !heading ||
        !/^## Part \d+ · Character \d+$/u.test(heading) ||
        extra !== undefined ||
        (label !== undefined && (label !== 'My annotation' || note === undefined))
      )
        return null;
      const text = indented(quote ?? '');
      const annotation = note === undefined ? '' : indented(note);
      if (!text || annotation === null || result.length >= 48) return null;
      result.push({ location: heading.slice(3), text, annotation });
    }
    return result;
  }
  const [words, note, extra] = ('\n\n' + body).split('\n\n## My note\n\n');
  if (extra !== undefined) return null;
  const raw = words!.slice(2);
  const text = raw.startsWith('> ') && !raw.includes('\n') ? literal(raw.slice(2)) : raw;
  return [{ location: '', text, annotation: note ? literal(note.replace(/  \n/g, '\n')) : '' }];
}

function readClip(source: string): ReviewedClip | null {
  const [heading, metadata, ...rest] = source.split('\n\n');
  if (!heading?.startsWith('# ') || heading.includes('\n') || !metadata || metadata.includes('\n')) return null;
  const title = heading.slice(2);
  if (!title.trim() || !/ · Accessed \d{4}-\d{2}-\d{2}$/u.test(metadata)) return null;
  let citation = metadata;
  let url = '';
  const marker = '[' + title + '](<';
  const start = metadata.indexOf(marker);
  if (start !== -1) {
    const end = metadata.indexOf('>)', start + marker.length);
    if (end === -1) return null;
    url = metadata.slice(start + marker.length, end);
    if (!/^https?:\/\/[^\s<>]+$/u.test(url)) return null;
    citation = metadata.slice(0, start) + title + metadata.slice(end + 2);
  }
  if (!citation.includes(title) || citation.includes('](<')) return null;
  const pieces = passages(rest.join('\n\n'));
  if (!pieces) return null;
  return {
    title: literal(title),
    citation: literal(citation),
    url,
    passages: pieces,
    selected: new Map(),
    includeURL: false,
  };
}

export type ClipReview = { clips: ReviewedClip[]; bytes: number; lines: number };

// A pasted set is untrusted text. Never infer identity from a title or follow a pasted address.
export function addClips(current: ClipReview, input: string): ClipReview | 'limit' | 'invalid' {
  const remaining = portableWritingLimits.fileBytes - current.bytes;
  if (input.length > remaining) return 'limit';
  const bytes = new TextEncoder().encode(input).length;
  if (bytes > remaining) return 'limit';
  if (!input.trim() || /[\0\r\uD800-\uDFFF]/u.test(input)) return 'invalid';
  const lines = current.lines + input.split('\n', 10_001).length;
  if (lines > 10_000) return 'limit';
  const sources = input.replace(/\n$/u, '').split('\n\n---\n\n');
  if (sources.length + current.clips.length > 32) return 'limit';
  // A separator inside a captured code sample could masquerade as another source.
  if (sources.length > 1 && /^```/mu.test(input)) return 'invalid';
  const clips = [...current.clips];
  for (const source of sources) {
    const clip = readClip(source);
    if (!clip) return 'invalid';
    const match = clips.findIndex((other) => (clip.url && other.url === clip.url) || other.citation === clip.citation);
    if (match >= 0) clip.matches = match + 1;
    clips.push(clip);
  }
  return { clips, bytes: current.bytes + bytes, lines };
}

export function clipDraft(
  clips: ReviewedClip[],
  target: 'memo' | { title: string; defaultTitle?: string | undefined },
) {
  const chosen = clips.filter((clip) => clip.selected.size);
  const text = chosen
    .map((clip) => {
      const lines = [clip.citation];
      if (clip.includeURL && clip.url) lines.push(clip.url);
      for (const piece of clip.passages) {
        if (!clip.selected.has(piece)) continue;
        if (piece.location) lines.push(piece.location);
        if (clip.excerpts?.length && !piece.location) {
          for (const { start, end, location } of clip.excerpts) lines.push(location, piece.text.slice(start, end));
        } else if (piece.text) lines.push(piece.text);
        if (clip.selected.get(piece)) lines.push('My annotation', piece.annotation);
      }
      return lines.join('\n');
    })
    .join('\n\n');
  if (target === 'memo') {
    // Only the visible projection crosses into the Text editor. No link marks or Markdown interpretation.
    if (!text.trim()) return null;
    const body = fromPlainText(text);
    if (
      documentText(body) !== text ||
      new TextEncoder().encode(JSON.stringify(body)).length > portableWritingLimits.snapshotBytes
    )
      return null;
    return { body, text, title: '' };
  }
  const { title, defaultTitle } = target;
  const suggested = chosen.length === 1 ? chosen[0]!.title.trim() : '';
  const body = selectedMemoBody(text);
  return (
    body && { body, text, title: title === defaultTitle && suggested && suggested.length <= 512 ? suggested : title }
  );
}
