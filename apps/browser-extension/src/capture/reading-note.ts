import { captureSource, sourceAddress } from '@rezics/web-clipper';
import { excerpt, highlightMarkdown, savedText } from './highlights';
import type { ClipExportSource } from './clip-export';
import type { Entry, SavedClip } from './saved';

export function pickedHighlight(
  item: Pick<Entry, 'id' | 'title' | 'host'> & { highlight?: Omit<NonNullable<Entry['highlight']>, 'note'> },
) {
  const { start, end, exact, label, revision } = item.highlight!;
  return {
    id: item.id,
    title: item.title,
    host: item.host,
    start,
    end,
    exact,
    label,
    revision,
    key: JSON.stringify([item.id, revision, start, end]),
  };
}
export type PickedHighlight = ReturnType<typeof pickedHighlight>;

export function currentMark(pick: PickedHighlight, clip?: SavedClip) {
  if (!clip || clip.revision !== pick.revision) return;
  const mark = clip.highlights?.find(({ start, end }) => start === pick.start && end === pick.end);
  if (mark && excerpt(savedText(clip), mark) === pick.exact) return mark;
}

export function sourceLink(clip: SavedClip) {
  try {
    return sourceAddress(captureSource(clip.url)) === clip.url ? clip.url : '';
  } catch {
    return '';
  }
}

export type SourceChoice = 'citation' | 'link';

export function readingNote(
  groups: Map<string, PickedHighlight[]>,
  records: Map<string, SavedClip>,
  sources: Map<string, SourceChoice>,
  notes: Set<string>,
) {
  const result: ClipExportSource[] = [];
  for (const [id, picks] of groups) {
    const clip = records.get(id);
    if (!clip) return;
    const choice = sources.get(id);
    const url = choice === 'link' ? sourceLink(clip) : '';
    const title = choice ? clip.title : 'Source ' + (result.length + 1);
    const passages: string[] = [];
    for (const pick of picks) {
      const mark = currentMark(pick, clip);
      if (!mark) return;
      passages.push(highlightMarkdown(pick.label, pick.exact, notes.has(pick.key) ? mark.note : ''));
    }
    result.push({
      clip: {
        id,
        revision: clip.revision,
        captured: clip.captured,
        mode: clip.mode,
        title,
        originalTitle: title,
        author: choice ? clip.author : '',
        site: choice ? clip.site : '',
        published: choice ? clip.published : '',
        url,
        markdown: passages.join('\n\n'),
        quote: null,
        identifiers: [],
        subjectId: '',
        tags: '',
        note: '',
      },
      include: { url: !!url, body: true, note: false },
    });
  }
  return result;
}
