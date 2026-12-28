import type { ResearchNote } from './note-library';
import { noteReferences } from './note-references';
import { readLibrary, workspace } from './store';

export async function readNoteReview(spaceId: string, draft: ResearchNote) {
  const owner = workspace(await readLibrary(), spaceId);
  const saved = owner.notes?.find((note) => note.id === draft.id);
  if (!saved) throw new Error('This note was removed. Your draft is still in this tab.');
  const ids = [...new Set([...saved.references, ...draft.references])];
  const links = noteReferences(owner, ids);
  return { saved, links: ids.map((id) => links.get(id)!) };
}

export type Review = Awaited<ReturnType<typeof readNoteReview>>;

export type Choice = {
  label: string;
  draft: string;
  saved: string;
  selected?: 'draft' | 'saved' | 'custom';
  custom?: string;
};

function choice(label: string, base: string, draft: string, saved: string): Choice {
  return { label, draft, saved, selected: base === draft ? 'saved' : base === saved ? 'draft' : undefined };
}

// Retain the actual separators, including blank lines and the final newline.
// Oversized comparisons can still be reviewed as a whole, without a line index.
function lines(text: string) {
  const result: string[] = [];
  for (const match of text.matchAll(/[^\r\n]+(?:\r\n?|\n)?|\r\n?|\n/g)) {
    if (result.length === 4096) return;
    result.push(match[0]);
  }
  return result;
}

function range(base: string[], edited: string[], side: 'draft' | 'saved') {
  const common = Math.min(base.length, edited.length);
  let start = 0;
  while (start < common && base[start] === edited[start]) start++;
  let suffix = 0;
  while (suffix < common && base.at(-1 - suffix) === edited.at(-1 - suffix)) suffix++;
  // A repeated line could put the same insertion or deletion at either end.
  if (start + suffix > common) return;
  return { start, end: base.length - suffix, text: edited.slice(start, edited.length - suffix).join(''), side };
}

function passages(base: string, draft: string, saved: string): (Choice | string)[] {
  if (draft === saved) return [draft];
  const whole = () => [choice('Note text', base, draft, saved)];
  const original = lines(base);
  const local = lines(draft);
  const current = lines(saved);
  if (!original || !local || !current) return whole();
  const changes: NonNullable<ReturnType<typeof range>>[] = [];
  for (const side of ['draft', 'saved'] as const) {
    if ((side === 'draft' ? draft : saved) === base) continue;
    const change = range(original, side === 'draft' ? local : current, side);
    if (!change) return whole();
    changes.push(change);
  }
  // Treat each writer's edits as a single span. Never interleave overlapping spans.
  changes.sort((a, b) => a.start - b.start);
  if (changes.length === 2 && (changes[0].start === changes[1].start || changes[0].end > changes[1].start))
    return whole();
  const parts: (Choice | string)[] = [];
  let cursor = 0;
  for (const { start, end, text, side } of changes) {
    const previous = original.slice(start, end).join('');
    const label =
      start === end
        ? start
          ? 'After line ' + start
          : 'Start of note'
        : start + 1 === end
          ? 'Line ' + end
          : 'Lines ' + (start + 1) + '–' + end;
    parts.push(original.slice(cursor, start).join(''), {
      label,
      draft: side === 'draft' ? text : previous,
      saved: side === 'saved' ? text : previous,
      selected: side,
    });
    cursor = end;
  }
  parts.push(original.slice(cursor).join(''));
  return parts;
}

export function reviewParts(base: ResearchNote, draft: ResearchNote, saved: ResearchNote) {
  return [
    draft.name === saved.name ? draft.name : choice('Title', base.name, draft.name, saved.name),
    ...passages(base.body, draft.body, saved.body),
  ];
}

export function chosen(part: Choice | string) {
  if (typeof part === 'string') return part;
  return part.selected ? part[part.selected] : undefined;
}
