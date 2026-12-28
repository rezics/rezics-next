import { createContext, useContext } from 'react';
import {
  BookTransferError,
  type BookLookup,
  type BookMatch,
  type BookOutcome,
  type BookSelection,
} from '@rezics/client/book-transfer';
import type { VndbVisit } from '../../personal-list-import/visit';

export type BookTransferPort = {
  preview: (rows: BookLookup[], visit: VndbVisit) => Promise<BookMatch[]>;
  apply: (rows: BookSelection[], visit: VndbVisit) => Promise<BookOutcome[]>;
};
export const BookTransferContext = createContext<BookTransferPort | null>(null);

async function send(
  command: { kind: 'preview'; rows: BookLookup[] } | { kind: 'apply'; confirmed: true; rows: BookSelection[] },
  visit: VndbVisit,
) {
  const { transferBooks } = await import('./server');
  if (!visit.current()) throw new BookTransferError(403);
  const reply = await transferBooks({
    data: { expectedReader: visit.subject, expectedCredential: visit.csrfToken, command },
    headers: { 'X-CSRF-Token': visit.csrfToken },
    signal: visit.controller.signal,
  });
  if (reply.kind === 'failed') throw new BookTransferError(reply.status, reply.retryAfter);
  return reply;
}

const production: BookTransferPort = {
  async preview(rows, visit) {
    const reply = await send({ kind: 'preview', rows }, visit);
    if (reply.kind !== 'preview') throw new BookTransferError(503);
    return reply.rows;
  },
  async apply(rows, visit) {
    const reply = await send({ kind: 'apply', confirmed: true, rows }, visit);
    if (reply.kind !== 'apply') throw new BookTransferError(503);
    return reply.rows;
  },
};

export function useBookTransfer() {
  return useContext(BookTransferContext) ?? production;
}
