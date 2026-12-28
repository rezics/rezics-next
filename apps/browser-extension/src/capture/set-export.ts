import { sameCapture, type SavedClip } from './saved';
import { defaultInclusion, type Inclusion } from './clip-export';

// A local ID must still refer to the same capture, even if a second copy has the same page and text.
function sameSource(before: SavedClip, after: SavedClip) {
  return (
    after.id === before.id &&
    after.captured === before.captured &&
    sameCapture(before, after) &&
    Number.isSafeInteger(after.revision) &&
    after.revision >= before.revision
  );
}

// Compare a bounded device snapshot in the reader's order. Never find a substitute by address.
export function compareSetExport(
  ids: string[],
  clips: Map<string, SavedClip>,
  current: Map<string, SavedClip>,
  options: Map<string, Inclusion>,
) {
  let first: number | undefined;
  const revised: number[] = [];
  const missing: number[] = [];
  const choices = new Map(options);
  const notes = new Set<string>();
  for (const [index, id] of ids.entries()) {
    const before = clips.get(id);
    const after = current.get(id);
    if (!after) {
      first ??= index;
      missing.push(index + 1);
      choices.delete(id);
      continue;
    }
    if (before && !sameSource(before, after)) {
      return { replaced: index + 1 };
    }
    if (
      before &&
      after.revision === before.revision &&
      before.note === after.note &&
      before.title === after.title &&
      before.author === after.author &&
      before.site === after.site &&
      before.published === after.published &&
      before.subjectId === after.subjectId
    )
      continue;
    first ??= index;
    revised.push(index + 1);
    if (before && before.note !== after.note) notes.add(id);
    // Never apply a previous annotation choice to new words, or add an address or passage on refresh.
    const prior = before && (options.get(id) ?? defaultInclusion(before));
    choices.set(id, {
      url: prior?.url ?? false,
      body: prior?.body ?? false,
      note: !!prior?.note && before?.note === after.note,
    });
  }

  const changes = [];
  if (revised.length) changes.push((revised.length === 1 ? 'Clip ' : 'Clips ') + revised.join(', ') + ' changed.');
  if (missing.length)
    changes.push(
      missing.length === 1 ? 'Clip ' + missing[0] + ' is missing.' : 'Clips ' + missing.join(', ') + ' are missing.',
    );
  if (notes.size) changes.push('Changed annotations are excluded.');
  return { first, choices, notes, summary: changes.join(' '), incomplete: missing.length > 0 };
}
