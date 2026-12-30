import type { AvatarSummary } from './ports.ts';

/** Optional public presentation, never searchable text or evidence of Account eligibility. */
export type AccountBiography =
  | { state: 'available'; text: string; truncated: boolean }
  | { state: 'absent' | 'withheld' | 'unavailable' };
export type AccountContext = {
  biography: AccountBiography;
  followTarget:
    | { state: 'available'; id: string; label: string; type: string; source: string }
    | { state: 'unavailable' };
};
export const ACCOUNT_CONTEXT_LIMITS = Object.freeze({ biographyBytes: 1024, contextBytes: 8192, pageSize: 100 });

export type IndexedAccount = {
  id: string;
  accountKind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  revision: bigint;
};
export type AccountSnapshot = { partition: number; position: bigint; accounts: IndexedAccount[] };
export type AccountPageKey = { route: number; id: string };
export type AccountFrontier = AccountPageKey;
export type AccountPage = AccountSnapshot & { next: AccountPageKey | null };

/** Accounts' native partition source. Its count is generation evidence, never query or kind-count evidence. */
export interface AccountDiscoverySource {
  read(partition: number, ids: readonly string[]): Promise<AccountSnapshot>;
  readHomes?(
    homes: readonly Readonly<{ partition: number; ids: readonly string[] }>[],
  ): Promise<readonly AccountSnapshot[]>;
  count(partition: number): Promise<{ partition: number; position: bigint; count: number }>;
  countPartitions?(
    partitions: readonly number[],
    options?: { includeRawAbsence?: boolean },
  ): Promise<ReadonlyMap<number, { position: bigint; count: number; rawEmpty?: boolean }>>;
  readEmptyFirstPages?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
  page(partition: number, after: AccountPageKey | null, limit: number): Promise<AccountPage>;
}

export type AccountDiscoverySummary = {
  context?: AccountContext;
  id: string;
  accountKind: 'actor' | 'organization';
  handle: string | null;
  displayName: string | null;
  automated: boolean;
  operatorId: string | null;
  avatar: AvatarSummary | null;
  verifiedAgent: { id: string; label: string; type: string } | null;
};
