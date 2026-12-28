import { FIC_DRAFT_BYTES, isFicDraft, type FicDraft, type FicItem } from '@rezics/operations/fic';
import { ficLinkFile } from '@rezics/operations/fic-source';
import { ficDraft } from './model';
import { covered } from './today';

export const fileLimit = 200;
export const fileBytes = fileLimit * (FIC_DRAFT_BYTES + 1) + 1024;
type Portable = { format: 'rezics-fic-v1'; versions: FicDraft[] };
type Connect = NonNullable<ReturnType<typeof ficLinkFile>>;

/** A movable reading diary omits every group reference. Library's complete owner archive includes those IDs. */
export function portableVersion(item: FicItem): FicDraft {
  const { postIds: _private, ...version } = ficDraft(item);
  return version;
}

// Validated drafts are closed JSON. Object order can change in transit. List order, absences and dates matter.
function diaryKey(draft: FicDraft) {
  return JSON.stringify(draft, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  );
}

/** One visible shelf entry can account for one file row. A receipt already accounts for its own row. */
export function compareFicFile(versions: FicDraft[], receipts: ReadonlyMap<number, string>) {
  const copies = new Map<string, number[]>();
  const saved = new Set(receipts.values());
  versions.forEach((draft, index) => {
    if (receipts.has(index) || covered(draft)) return;
    const key = diaryKey(draft);
    const rows = copies.get(key);
    if (rows) rows.push(index);
    else copies.set(key, [index]);
  });
  return {
    initial: new Map<string, number>(),
    reduce(before: ReadonlyMap<string, number>, page: FicItem[]) {
      const found = new Map(before);
      const used = new Set(found.values());
      for (const item of page) {
        if (saved.has(item.id) || found.has(item.id) || covered(item)) continue;
        const index = copies.get(diaryKey(portableVersion(item)))?.find((i) => !used.has(i));
        if (index === undefined) continue;
        found.set(item.id, index);
        used.add(index);
      }
      return found;
    },
  };
}

function portable(draft: unknown): draft is FicDraft {
  return isFicDraft(draft) && draft.postIds === undefined;
}

export function portableFile(versions: FicDraft[]): Portable {
  if (!versions.length || versions.length > fileLimit || !versions.every(portable))
    throw new TypeError('Invalid Fic file');
  return { format: 'rezics-fic-v1', versions };
}

/** Only the two dedicated personal formats. Never parse or reshape a native Library recovery archive here. */
export function readFicFile(input: Uint8Array): Portable | Connect | undefined {
  if (!input.length || input.length > fileBytes) return;
  try {
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input));
    if (!value || typeof value !== 'object' || Object.keys(value).length !== 2 || !('format' in value)) return;
    if (value.format === 'rezics-fic-link-v1' && 'source' in value && typeof value.source === 'string')
      return ficLinkFile(value.source);
    if (value.format === 'rezics-fic-v1' && 'versions' in value && Array.isArray(value.versions))
      return portableFile(value.versions);
  } catch {
    return;
  }
}
