import { book, bookEditions, bookId } from '../fixtures/book-showcase';
import inventory from '../recorded/library-copies.json';
import { storyAccountId, storyViewerId } from './identities';

export type ScanMode = 'scan' | 'scan-compare' | 'scan-retry' | 'scan-pages';

export function scanFixture(mode: ScanMode) {
  const edition = bookEditions[2]!;
  const subject = (id: string) => ({
    id,
    type: 'bf:Instance',
    label:
      mode === 'scan-compare' ? book.label : (bookEditions.find((item) => item.id === id)?.labels.en ?? book.label),
  });
  const original = {
    ...inventory.copies[0]!,
    subjectId: edition.id,
    subject: subject(edition.id),
    kind: 'physical',
    note: 'Signed on the title page.',
  };
  const rows =
    mode === 'scan-pages'
      ? [
          ...Array.from({ length: 100 }, (_, i) => ({
            ...original,
            id: bookId(5000 + i),
            location: 'Archive shelf ' + (i + 1),
            note: null,
          })),
          original,
        ]
      : [original];
  const receipts = new Map<string, typeof original>();
  let interrupted = mode === 'scan-retry';
  let pendingLoanFailure = false;
  const failure = { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
  return async (request: Request) => {
    if (storyAccountId() !== storyViewerId) return { status: 403, code: 'forbidden' };
    const url = new URL(request.url);
    if (url.pathname === '/v1/copy-loans') {
      if (!pendingLoanFailure || !url.searchParams.has('copyIds')) return;
      pendingLoanFailure = false;
      return failure;
    }
    if (url.pathname.startsWith('/v1/copies/')) {
      const id = url.pathname.split('/').at(-1);
      const copy = [...rows, ...receipts.values()].find((item) => item.id === id);
      return copy ? { status: 200, copy } : { status: 404, code: 'not_found' };
    }
    if (request.method === 'POST') {
      const key = request.headers.get('idempotency-key');
      const input = (await request.json()) as typeof original;
      if (
        !key ||
        !bookEditions.some((item) => item.id === input.subjectId) ||
        input.kind !== 'physical' ||
        input.status !== 'owned'
      )
        return failure;
      const replay = receipts.get(key);
      if (replay) return { status: 201, copy: replay };
      const copy = { ...input, id: crypto.randomUUID(), revision: 1, subject: subject(input.subjectId) };
      receipts.set(key, copy);
      if (mode === 'scan-retry' && receipts.size === 1) return failure;
      return { status: 201, copy };
    }
    const id = url.searchParams.get('subjectId');
    if (id && interrupted) {
      interrupted = false;
      pendingLoanFailure = true;
      return failure;
    }
    const offset = Number(url.searchParams.get('cursor') ?? 0);
    const copies = [...rows, ...receipts.values()].filter((copy) => !id || copy.subjectId === id);
    return {
      status: 200,
      copies: copies.slice(offset, offset + 100),
      next: copies.length > offset + 100 ? String(offset + 100) : null,
    };
  };
}
