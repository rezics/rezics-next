import type {
  ApplicationDataKey,
  ApplicationDataKind,
  ApplicationDataRecord,
  LauncherPreferences,
} from '@rezics/client';
import type { QueuedCommand } from '@rezics/client/offline-queue';

export type PreferenceAction =
  | 'queue-overlay'
  | 'queue-favorites'
  | 'queue-both'
  | 'queue-delete'
  | 'pull-overlay'
  | 'pull-favorites'
  | 'export';
export type PreferenceReview = {
  review: string;
  local: Required<LauncherPreferences>;
  remote: ApplicationDataRecord<'settings'>;
  cached: boolean;
  writable: boolean;
};
export type PendingChange = Omit<QueuedCommand<unknown>, 'payload'> &
  ApplicationDataKey & {
    revision: number;
    generation: number;
    deleted: boolean;
    title?: string;
  };
export type ChangeReview = {
  review: string;
  key: string;
  queued: ApplicationDataRecord;
  remote: ApplicationDataRecord;
  writable: boolean;
};
export type CloudChanges = {
  generation: number;
  hasMore: boolean;
  items: (ApplicationDataKey & { revision: number; deleted: boolean })[];
};
export type DataReview = {
  review: string;
  generation: number;
  counts: Partial<Record<ApplicationDataKind, number>>;
  writable: boolean;
};
export interface CloudApi {
  reviewSyncPreferences(source: 'live' | 'cache'): Promise<PreferenceReview>;
  applySyncPreferences(review: string, action: PreferenceAction): Promise<boolean>;
  syncPending(): Promise<{ origin: string; entries: PendingChange[] }>;
  syncChanges(): Promise<CloudChanges>;
  syncCompare(key: string): Promise<ChangeReview>;
  syncResolve(review: string): Promise<void>;
  syncSend(review: string): Promise<void>;
  syncDiscard(key: string): Promise<void>;
  syncForgetCache(): Promise<void>;
  reviewSyncData(): Promise<DataReview>;
  exportSyncData(review: string): Promise<boolean>;
  clearSyncData(review: string): Promise<void>;
}

export const cloudCommands = [
  'reviewSyncPreferences',
  'applySyncPreferences',
  'syncPending',
  'syncChanges',
  'syncCompare',
  'syncResolve',
  'syncSend',
  'syncDiscard',
  'syncForgetCache',
  'reviewSyncData',
  'exportSyncData',
  'clearSyncData',
] as const satisfies readonly (keyof CloudApi)[];
