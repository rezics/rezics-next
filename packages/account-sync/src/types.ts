import type { ReplicaArea, SyncChange, SyncEntry, SyncMutation, SyncPage } from '@rezics/operations/account-sync';

export type LocalChange = { id: string; prior: string | null; next: string | null };

export type SyncAdapter<Area extends ReplicaArea = ReplicaArea> = {
  owner: string;
  site?: string;
  area: Area;
  /** A complete, validated reader-owned selection. Partial reads must fail, never imply deletion. */
  read(signal: AbortSignal): Promise<Map<string, string>>;
  /** Compare and replace one item inside the feature's own local transaction. */
  apply(id: string, expected: string | null, next: string | null, signal: AbortSignal): Promise<boolean>;
  /** A whole-shelf store can validate the final set and commit a restore in one transaction. */
  applyBatch?(changes: readonly LocalChange[], signal: AbortSignal): Promise<boolean>;
  describe?(id: string, value: string, other?: string | null): string;
  merge?(id: string, base: string | null, local: string | null, remote: string | null): string | null | undefined;
};
export class SyncCapacityError extends Error {}
export class SyncAccessError extends Error {}
export class SyncRace extends Error {}
export class ResetRequired extends Error {}
export type Collision = { id: string; revision: number; local: string | null; remote: string | null };
export type Decision = Collision & { use: 'local' | 'remote' };
export type Row = SyncEntry & { base?: string | null };
export type Journal = {
  stamp: string | null;
  generation?: number;
  cursor?: string;
  rows: Map<string, Row>;
  pending?: { key: string; changes: SyncChange[] };
};
export type SyncStatus =
  | 'off'
  | 'working'
  | 'current'
  | 'offline'
  | 'conflict'
  | 'denied'
  | 'capacity'
  | 'reset'
  | 'error';
export type SyncState = { enabled: boolean; status: SyncStatus; conflicts: Collision[]; cursor?: string };

export type SyncTransport = {
  read(cursor: string | undefined, signal: AbortSignal): Promise<SyncPage | null>;
  write(mutation: SyncMutation, key: string, signal: AbortSignal): Promise<void>;
};
