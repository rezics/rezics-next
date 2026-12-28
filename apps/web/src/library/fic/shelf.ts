import type { FicDraft, FicItem, FicPage } from '@rezics/operations/fic';

export type FicSelection = { cursor?: string; postId?: string; limit?: number };
export type FicEdit =
  | { kind: 'create'; key: string; draft: FicDraft }
  | { kind: 'update'; key: string; id: string; revision: number; draft: FicDraft }
  | { kind: 'remove'; key: string; id: string; revision: number };
export type FicReceipt = { id: string; revision: number };

/** Readers follow next even after an empty page. Keep one intent through an uncertain retry. */
export interface FicShelf {
  kind: 'device' | 'account';
  isCurrent(): boolean;
  list(selection: FicSelection): Promise<FicPage>;
  get(id: string): Promise<FicItem>;
  commit(edit: FicEdit): Promise<FicReceipt>;
}

export type FicFailure = 'blocked' | 'changed' | 'storage' | 'invalid' | 'unknown' | 'unavailable';
export class FicError extends Error {
  constructor(readonly code: FicFailure) {
    super(code);
  }
}

export function current(check: () => boolean) {
  if (!check()) throw new FicError('blocked');
}
