import { citation, markdown } from '@rezics/web-clipper';
import type { SavedClip } from './saved';
import { setLimit, validSelection } from './selection';

export type Inclusion = { url: boolean; body: boolean; note: boolean };
export type ClipExportSource = { clip: SavedClip; include: Inclusion };

export function hasQueryOrFragment(url: string) {
  return /[?#]/.test(url);
}

export function defaultInclusion(clip: SavedClip): Inclusion {
  return { url: !hasQueryOrFragment(clip.url), body: !!clip.quote, note: false };
}

export type ClipExport = {
  markdown: string;
  citation: string | null;
  subjectId: string;
};

// The host supplies complete, already captured records in review order. Never resolve missing entries here.
export function prepareClipExport(sources: readonly ClipExportSource[]): ClipExport {
  if (sources.length > setLimit || !validSelection(sources.map((source) => source?.clip?.id)))
    throw new RangeError('Choose 1 to ' + setLimit + ' different clips.');

  const first = sources[0]!.clip;
  const parts: string[] = [];
  let singleCitation: string | null = null;
  let subjectId = first.subjectId;
  for (const { clip, include } of sources) {
    if (typeof include?.url !== 'boolean' || typeof include.body !== 'boolean' || typeof include.note !== 'boolean')
      throw new TypeError('Choose whether to include the source URL, body and annotation for each clip.');

    // A query may identify another page. Withhold the entire citation address, leaving body links independent.
    const projected = {
      mode: clip.mode,
      title: clip.title,
      author: clip.author,
      site: clip.site,
      published: clip.published,
      captured: clip.captured,
      url: include.url ? clip.url : '',
      markdown: include.body ? clip.markdown : '',
      quote: null,
      identifiers: [],
    };
    parts.push(markdown(projected, include.note ? clip.note : ''));
    if (sources.length === 1) singleCitation = citation(projected);
    if (clip.subjectId !== first.subjectId) subjectId = '';
  }
  return { markdown: parts.join('\n---\n\n'), citation: singleCitation, subjectId };
}
