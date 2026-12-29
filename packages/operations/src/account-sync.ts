/** Only these first-party features have an account replica. Device stores do not register themselves. */
export const syncAreas = [
  'reading-orders',
  'chapter-marks',
  'study',
  'passage-notes',
  'comparison-notes',
  'research-projects',
  'issue-marks',
  'shortcuts',
  'rank-boards',
  'reading-plans',
  'passage-bookmarks',
  'issue-stars',
  'benchmarks',
  'ending-guides',
  'reader-display',
  'opening-scenarios',
  'video-positions',
] as const;
export type SyncArea = (typeof syncAreas)[number];
export const companionAreas = ['workspace-library', 'connect-library'] as const;
export type CompanionArea = (typeof companionAreas)[number];
export const installedSyncAreas = [...syncAreas, ...companionAreas] as const;
export type ReplicaArea = (typeof installedSyncAreas)[number];
export const isReplicaArea = (value: unknown): value is ReplicaArea =>
  typeof value === 'string' && installedSyncAreas.some((area) => area === value);
export type SyncHeads = {
  writable: boolean;
  items: { area: SyncArea; generation: number; sequence: string }[];
};
export const syncLimits = {
  entries: 4096,
  bytes: 1024 * 1024,
  batch: 16,
  key: '^[A-Za-z0-9_-]{1,96}$',
  revision: 2147483647,
} as const;
const key = new RegExp(syncLimits.key);
export const isSyncId = (id: unknown): id is string => typeof id === 'string' && key.test(id);
export const isSyncArea = (area: unknown): area is SyncArea =>
  typeof area === 'string' && syncAreas.some((choice) => choice === area);

export type SyncChange = { id: string; expectedRevision: number; value: string | null };
export type SyncMutation =
  | { operation: 'save'; generation: number; changes: SyncChange[] }
  | { operation: 'clear'; cursor: string };
export type SyncEntry = { id: string; revision: number; value: string | null };
export type SyncPage = {
  items: SyncEntry[];
  cursor: string;
  hasMore: boolean;
  writable: boolean;
  generation: number;
};

// Application Data stores a private JSON document verbatim. Each feature additionally decodes
// its own closed profile before applying a document or rendering a local conflict description.
export function syncDocumentBytes(value: unknown): number {
  if (typeof value !== 'string' || value.length > syncLimits.bytes || value[0] !== '{') return 0;
  const bytes = new TextEncoder().encode(value).length;
  if (bytes > syncLimits.bytes) return 0;
  try {
    const record = JSON.parse(value);
    if (!record || typeof record !== 'object' || Array.isArray(record) || !Object.keys(record).length) return 0;
    return bytes;
  } catch {
    return 0;
  }
}

export * from './video-position.ts';
