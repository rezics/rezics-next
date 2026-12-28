import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { CANONICAL_ID, type ChecklistRow, type ChecklistViewerBinding } from './contract';
import { bangumiIdentity, bangumiProgressFormat, bangumiRowLimit } from './bangumi-progress';

export const episodeFileLimit = 500;
const format = 'rezics-episode-marks';
const maxBytes = 1024 * 1024;

export type FileMark = { id: string; marked: boolean; label: string; reference?: string };
export type BangumiFile = {
  source: 'bangumi';
  entries: Map<string, FileMark>;
  ordinary: Map<string, { number: string; titles: string[] }>;
  ignored: number;
  identity: Awaited<ReturnType<typeof bangumiIdentity>> | null;
  pairs: Map<string, string>;
};
export type EpisodeFile = { source: 'device'; entries: Map<string, FileMark> } | BangumiFile;

export function knownEpisodes(rows: readonly ChecklistRow[]) {
  return rows.flatMap((row) =>
    row.membership === 'member' && row.episodeSubjectId && row.completed !== null
      ? [{ row, id: row.episodeSubjectId, marked: row.completed }]
      : [],
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 1024;
}

function caption(parts: unknown[]) {
  return parts
    .filter(Boolean)
    .join(' · ')
    .replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ')
    .trim();
}

function device(input: Record<string, unknown>, parent: string): EpisodeFile | 'parent' | null {
  if (
    input.format !== format ||
    input.version !== 1 ||
    !Array.isArray(input.episodes) ||
    !input.episodes.length ||
    input.episodes.length > episodeFileLimit
  )
    return null;
  if (input.parent !== parent) return 'parent';
  const entries = new Map<string, FileMark>();
  for (const row of input.episodes) {
    if (!record(row)) return null;
    const { id, marked, ordinal, title, language } = row;
    if (
      typeof id !== 'string' ||
      !CANONICAL_ID.test(id) ||
      entries.has(id) ||
      typeof marked !== 'boolean' ||
      ![ordinal, title, language].every((part) => part === null || text(part))
    )
      return null;
    entries.set(id, { id, marked, label: caption([ordinal, title, language]) });
  }
  return { source: 'device', entries };
}

// Bangumi v0 getUserSubjectEpisodeCollection. Only the collection type carries
// watch evidence. episode.type, sort and ep describe the episode itself.
function bangumi({ data, limit, offset, total }: Record<string, unknown>): BangumiFile | null {
  if (
    !Array.isArray(data) ||
    !integer(limit) ||
    !integer(offset) ||
    !integer(total) ||
    limit < 1 ||
    limit > 1000 ||
    data.length > limit ||
    data.length > bangumiRowLimit ||
    offset + data.length > total
  )
    return null;
  const entries = new Map<string, FileMark>();
  const ordinary: BangumiFile['ordinary'] = new Map();
  const seen = new Set<number>();
  const repeated = new Set<number>();
  const numbers = new Set<number>();
  for (const row of data) {
    if (!record(row) || !integer(row.type) || row.type > 3 || !record(row.episode)) return null;
    const { id, type, sort, ep, name, name_cn } = row.episode;
    if (
      !integer(id) ||
      !id ||
      seen.has(id) ||
      !integer(type) ||
      type > 3 ||
      typeof sort !== 'number' ||
      !Number.isFinite(sort) ||
      (ep != null && (typeof ep !== 'number' || !Number.isFinite(ep))) ||
      !text(name) ||
      !text(name_cn)
    )
      return null;
    seen.add(id);
    if (numbers.has(sort)) repeated.add(sort);
    numbers.add(sort);
    if (row.type !== 2) continue;
    if (type === 0 && Number.isSafeInteger(sort) && sort > 0 && (ep == null || ep === sort)) {
      ordinary.set(String(id), { number: String(sort), titles: [name, name_cn] });
    }
    const kind = ['EP', 'SP', 'OP', 'ED'][type];
    const label = caption([
      `#${id}`,
      `${kind} ${sort}`,
      type === 0 && ep != null && ep !== sort && `ep ${ep}`,
      name,
      name_cn,
    ]);
    entries.set(String(id), { id: String(id), label, marked: true });
  }
  for (const [id, item] of ordinary) if (repeated.has(Number(item.number))) ordinary.delete(id);
  return {
    source: 'bangumi',
    entries,
    ordinary,
    ignored: data.length - entries.size,
    pairs: new Map(),
    identity: null,
  };
}

// A label can suggest a pair within this file and window. Only the viewer establishes identity.
export function possiblePairs(file: BangumiFile, rows: readonly ChecklistRow[]) {
  const matches = new Map<string, FileMark>();
  const known = knownEpisodes(rows);
  const normalize = (value: string | null) => value?.normalize('NFC').trim() ?? '';
  const claimed = new Set(file.pairs.values());
  const byNumber = new Map<string, ChecklistRow[]>();
  for (const { row } of known) {
    if (!row.ordinal) continue;
    const group = byNumber.get(row.ordinal) ?? [];
    group.push(row);
    byNumber.set(row.ordinal, group);
  }
  for (const [key, entry] of file.ordinary) {
    const group = byNumber.get(entry.number);
    if (group?.length !== 1) continue;
    const row = group[0]!;
    const id = row.episodeSubjectId!;
    const title = normalize(row.label);
    if (row.completed || claimed.has(id) || !/\p{L}/u.test(title) || !entry.titles.some((t) => normalize(t) === title))
      continue;
    if (!file.pairs.has(key)) matches.set(id, file.entries.get(key)!);
  }
  return matches;
}

export async function readEpisodeFile(file: File, binding: ChecklistViewerBinding) {
  if (file.size > maxBytes) return null;
  const bytes = await file.arrayBuffer();
  const input = parseCatalogueJson(new Uint8Array(bytes), maxBytes);
  if (!record(input)) return null;
  if (input.format === bangumiProgressFormat) return 'progress' as const;
  if (!('format' in input || 'episodes' in input)) {
    const page = bangumi(input);
    if (page) page.identity = await bangumiIdentity(binding, bytes).catch(() => null);
    return page;
  }
  const parsed = device(input, binding.subjectId);
  if (!parsed || parsed === 'parent') return parsed;
  const { entries } = parsed;
  // A different page of the same file can carry an identical title and number.
  const peers = identityPeers(
    [...entries.values()],
    (item) => item.id,
    (item) => [item.label],
  );
  for (const [id, group] of peers) {
    const item = entries.get(id)!;
    item.reference = shortenIdentifier(id, group);
  }
  return parsed;
}

export function episodeFileBlob(rows: readonly ChecklistRow[], parent: string) {
  const episodes = knownEpisodes(rows).map(({ id, marked, row }) => ({
    id,
    marked,
    ordinal: row.ordinal,
    title: row.label,
    language: row.language ?? null,
  }));
  const input = { format, version: 1, parent, episodes };
  const blob = new Blob([JSON.stringify(input, null, 2)], { type: 'application/json' });
  if (blob.size > maxBytes || !device(input, parent)) throw new Error('Unsupported episode snapshot');
  return blob;
}
