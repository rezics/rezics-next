import { deviceChanged } from '../device-changes';
import { excerpt, location, readingParts, savedText } from './highlights';
import { pickedHighlight, type PickedHighlight } from './reading-note';
import { setPageSize, transaction, type SavedClip } from './saved';
import { setLimit } from './selection';

type Reference = Pick<PickedHighlight, 'id' | 'revision' | 'start' | 'end'>;

export interface KeptHighlights {
  key: string;
  name: string;
  revision: string;
  refs: Reference[];
}

export function keptHighlights(name: string, picks: PickedHighlight[]): KeptHighlights {
  const label = name.trim();
  if (!label || label.length > 80) throw Error('Use a selection name up to 80 characters long.');
  return {
    name: label,
    key: label.normalize().toLowerCase(),
    revision: crypto.randomUUID(),
    refs: picks.map(({ id, revision, start, end }) => ({ id, revision, start, end })),
  };
}

export class SelectionChanged extends Error {}

export function checkSelection(previous: KeptHighlights, current?: KeptHighlights) {
  if (!current || current.revision !== previous.revision)
    throw new SelectionChanged('This selection changed or was forgotten. Choose a current selection.');
  return current;
}

function validate(refs: Reference[]) {
  if (
    !Array.isArray(refs) ||
    !refs.length ||
    refs.length > setLimit ||
    refs.some(
      (r) =>
        !r ||
        typeof r.id !== 'string' ||
        !r.id ||
        !Number.isSafeInteger(r.revision) ||
        r.revision < 1 ||
        !Number.isSafeInteger(r.start) ||
        !Number.isSafeInteger(r.end) ||
        r.start < 0 ||
        r.end <= r.start,
    ) ||
    new Set(refs.map((r) => JSON.stringify([r.id, r.start, r.end]))).size !== refs.length
  )
    throw Error('Invalid selection. Choose highlights again.');
}

export type SelectionEntry =
  | { status: 'intact' | 'changed'; pick: PickedHighlight; note: string }
  | { status: 'missing' | 'removed'; pick?: undefined; title?: string; label?: string };

// Saved text is immutable for a clip ID. Every edit, including a note change, advances the revision.
export function resolveHighlights(refs: Reference[], clips: Map<string, SavedClip>, saving?: PickedHighlight[]) {
  validate(refs);
  const parts = new Map<string, string[]>();
  return refs.map<SelectionEntry>(({ id, revision, start, end }, index) => {
    const clip = clips.get(id);
    const mark = clip?.highlights?.find((m) => m.start === start && m.end === end);
    const text = clip && savedText(clip);
    const available = clip && clip.id === id && Number.isSafeInteger(clip.revision) && clip.revision >= revision;
    // Only reopening can offer recovery. Saving a working selection still requires every original pick.
    if (
      saving &&
      (!available ||
        clip.revision !== revision ||
        !mark ||
        !text ||
        end > text.length ||
        excerpt(text, mark) !== saving[index]?.exact)
    )
      throw Error(
        'The copy for highlight ' + (index + 1) + (clip ? ' changed.' : ' is missing.') + ' Choose highlights again.',
      );
    if (!available) return { status: 'missing' };
    if (!text || end > text.length) return { status: 'missing' };
    if (!parts.has(id)) parts.set(id, readingParts(text));
    const { label } = location(parts.get(id)!, start);
    if (!mark) return { status: 'removed', title: clip.title, label };
    const exact = excerpt(text, mark);
    const pick = pickedHighlight({
      id,
      title: clip.title,
      host: new URL(clip.url).host,
      highlight: { start, end, revision: clip.revision, exact, label },
    });
    return { status: clip.revision === revision ? 'intact' : 'changed', pick, note: mark.note };
  });
}

export function listSelections(after?: string) {
  return transaction<{ items: KeptHighlights[]; more: boolean }>('selections', 'readonly', (store, done) => {
    const request = store.getAll(after ? IDBKeyRange.lowerBound(after, true) : undefined, setPageSize + 1);
    request.onsuccess = () =>
      done({ items: request.result.slice(0, setPageSize), more: request.result.length > setPageSize });
  });
}

// Check the name, membership and source revisions in one snapshot, including when saving.
function resolve(selection: KeptHighlights, saving?: PickedHighlight[]) {
  return transaction<SelectionEntry[]>(
    ['selections', 'clips'],
    saving ? 'readwrite' : 'readonly',
    (store, done, fail) => {
      const request = store.get(selection.key);
      request.onsuccess = () => {
        try {
          if (saving && request.result) throw Error('This name is in use. Choose another name.');
          const row = saving ? selection : checkSelection(selection, request.result);
          validate(row.refs);
          const ids = new Set(row.refs.map((r) => r.id));
          const clips = new Map<string, SavedClip>();
          const sources = store.transaction.objectStore('clips');
          let remaining = ids.size;
          for (const id of ids) {
            const read = sources.get(id);
            read.onsuccess = () => {
              if (read.result) clips.set(id, read.result);
              if (--remaining) return;
              try {
                done(resolveHighlights(row.refs, clips, saving));
                if (saving) store.add(row);
              } catch (error) {
                fail(error instanceof Error ? error : 'Could not check highlights.');
              }
            };
          }
        } catch (error) {
          // An interrupted batch already reports its storage failure through transaction.onabort.
          if (error instanceof DOMException && error.name === 'TransactionInactiveError') return;
          fail(error instanceof Error ? error : 'Could not check the selection.');
        }
      };
    },
  );
}

export async function saveSelection(name: string, picks: PickedHighlight[]) {
  await resolve(keptHighlights(name, picks), picks);
  deviceChanged('selections');
}

export function reopenSelection(selection: KeptHighlights) {
  return resolve(selection);
}

export function forgetSelection(selection: KeptHighlights) {
  return transaction<void>('selections', 'readwrite', (store, done, fail) => {
    const request = store.get(selection.key);
    request.onsuccess = () => {
      try {
        checkSelection(selection, request.result);
        store.delete(selection.key);
        store.transaction.addEventListener('complete', () => deviceChanged('selections'));
        done();
      } catch (error) {
        fail(error instanceof Error ? error : 'Could not forget this selection.');
      }
    };
  });
}
