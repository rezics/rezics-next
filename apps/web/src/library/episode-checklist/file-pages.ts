import {
  EPISODE_INSPECT_CAP,
  type ChecklistRow,
  type ChecklistViewerBinding,
  type EpisodePageRequest,
} from './contract';
import { matchingBinding } from './controller';
import { episodeFileBlob, episodeFileLimit, knownEpisodes } from './episode-file';
import type { ChecklistLoad } from './visit';

export const exportPageLimit = Math.floor(episodeFileLimit / EPISODE_INSPECT_CAP);

type ExportPage = {
  rows: ChecklistRow[];
  skipped: number;
  address: EpisodePageRequest;
};
export type EpisodeRange = {
  pages: ExportPage[];
  next: EpisodePageRequest | null;
};

export type ExportBlock = 'stale' | 'retired' | 'denied';
export type ExportFailure = 'unavailable' | 'large' | 'changed';

function sameFacts(left: ChecklistRow, right: ChecklistRow) {
  return (
    left.episodeSubjectId === right.episodeSubjectId &&
    left.completed === right.completed &&
    left.ordinal === right.ordinal &&
    left.label === right.label &&
    left.language === right.language
  );
}

export function sameRange(preview: EpisodeRange, fresh: EpisodeRange) {
  // Opaque cursors may be renewed. Compare the ordered disclosure and its boundary instead.
  return (
    !!preview.next === !!fresh.next &&
    preview.pages.length === fresh.pages.length &&
    preview.pages.every((page, index) => {
      const now = fresh.pages[index]!;
      return (
        page.skipped === now.skipped &&
        page.rows.length === now.rows.length &&
        page.rows.every((row, i) => sameFacts(row, now.rows[i]!))
      );
    })
  );
}

export async function readEpisodeRange(
  load: ChecklistLoad,
  binding: ChecklistViewerBinding,
  start: EpisodePageRequest,
  count: number,
  active: () => boolean,
  previous?: EpisodeRange,
): Promise<EpisodeRange | ExportBlock | ExportFailure | null> {
  const pages = previous?.pages.slice() ?? [];
  const seen = new Map(knownEpisodes(pages.flatMap((page) => page.rows)).map(({ id, row }) => [id, row]));
  let next: EpisodePageRequest | null = previous ? previous.next : start;
  while (next && pages.length < count && pages.length < exportPageLimit) {
    if (!active()) return null;
    const address: EpisodePageRequest = next;
    const page = await load(address);
    if (!active()) return null;
    if (page.kind === 'denied' || page.kind === 'retired' || page.kind === 'stale') return page.kind;
    if (
      !page.catalogue ||
      (page.kind !== 'ready' && page.kind !== 'empty') ||
      page.membership === 'unavailable' ||
      page.rows.length > EPISODE_INSPECT_CAP
    )
      return 'unavailable';
    if (!page.binding || !matchingBinding(binding, page.binding) || page.inspectRevision !== binding.revision)
      return 'stale';

    const rows: ChecklistRow[] = [];
    for (const { id, row } of knownEpisodes(page.rows)) {
      const prior = seen.get(id);
      if (prior && !sameFacts(prior, row)) return 'changed';
      if (prior) continue;
      seen.set(id, row);
      rows.push(row);
    }
    pages.push({ address, rows, skipped: page.rows.length - rows.length });
    const { next: cursor, session } = page.catalogue;
    if (cursor && pages.some((page) => page.address.cursor === cursor)) return 'stale';
    next = cursor ? { cursor, ...(session ? { session } : {}) } : null;
  }
  if (!seen.size) return 'unavailable';
  try {
    episodeFileBlob([...seen.values()], binding.subjectId);
  } catch {
    return 'large';
  }
  return { pages, next };
}
