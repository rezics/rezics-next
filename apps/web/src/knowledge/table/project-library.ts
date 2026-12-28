import type { ResearchTable, View } from './records';

export type Entry = {
  id: string;
  version: string;
  name: string;
  updated: number;
  count: number;
  board?: boolean;
};
export type Snapshot = { table: ResearchTable; view: View; page: number };
export type Project = Snapshot & { entry: Entry };
export type Location = 'device' | 'account';
export interface TableLibrary {
  can(action: 'create' | 'revise' | 'rename' | 'delete'): boolean;
  list(signal: AbortSignal, cursor?: string): Promise<{ items: Entry[]; nextCursor: string | null }>;
  open(entry: Entry, signal: AbortSignal): Promise<Project>;
  save(name: string, snapshot: Snapshot, signal: AbortSignal, previous?: Project): Promise<Project>;
  rename(entry: Entry, name: string, signal: AbortSignal): Promise<Entry>;
  remove(entry: Entry, signal: AbortSignal): Promise<void>;
}
export type Failure = 'changed' | 'removed' | 'full' | 'nameTaken' | 'unavailable' | 'uncertain' | 'denied';
export class LibraryError extends Error {
  constructor(readonly kind: Failure) {
    super(kind);
  }
}
export const failure = (error: unknown): Failure => (error instanceof LibraryError ? error.kind : 'unavailable');
