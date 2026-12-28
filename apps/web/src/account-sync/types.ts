import type { SyncAdapter as ReplicaAdapter } from '@rezics/account-sync/core';
import type { SyncArea } from '@rezics/operations/account-sync';

export type SyncAdapter = ReplicaAdapter<SyncArea>;
