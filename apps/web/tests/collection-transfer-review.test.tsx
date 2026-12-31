import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  collectionTransferDestinationRead,
  collectionTransferMatchedSource,
  collectionTransferReceipt,
  collectionTransferReceiptUpdate,
  type CollectionTransferReview,
} from '../src/library/collections/editor/collection-placement-journey/transfer';
import { CollectionTransferReceiptPanel } from '../src/library/collections/editor/collection-transfer-receipt';
import { CollectionTransferReviewPanel } from '../src/library/collections/editor/collection-transfer-review';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';

const review: CollectionTransferReview = {
  destination: { id: 'dest', title: 'Later shelf', revision: 4, visibility: 'unlisted' },
  after: 'anchor-1',
  anchor: { id: 'anchor-1', title: 'Repeated work', page: 2, position: 3 },
  sourceId: 'source',
  sourceTitle: 'Source shelf',
  sourceRevision: 7,
  sourceHref: '/en/collections/source',
  destinationHref: '/en/collections/dest',
  occurrences: [
    { id: 'occ-1', title: 'First occurrence', position: 2, note: 'First reading' },
    { id: 'occ-1-again', title: 'First occurrence', position: 4, note: 'Second reading' },
  ],
  memberIds: ['occ-1', 'occ-1-again'],
  idempotencyKey: 'key',
};

test('review keeps duplicate occurrence identities and the captured destination revision', () => {
  const previous = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const html = renderToStaticMarkup(
        createElement(CollectionTransferReviewPanel, {
          transfer: review,
          transferState: 'review',
          pending: false,
          conflict: false,
          draftFrozen: false,
          canWrite: true,
          canRead: true,
          headingRef: { current: null },
          onConfirm() {},
          onRetryExact() {},
          onReread() {},
          onCancel() {},
        }),
      );
      expect(html).toContain('data-transfer-occurrence="occ-1"');
      expect(html).toContain('data-transfer-occurrence="occ-1-again"');
      expect(html).toContain(m.library_member_occurrence({ title: 'First occurrence', position: 2 }));
      expect(html).toContain(m.library_member_occurrence({ title: 'First occurrence', position: 4 }));
      expect(html).toContain('Second reading');
      expect(html).toContain(`href="${review.sourceHref}"`);
      expect(html).toContain(`href="${review.destinationHref}"`);
      expect(html).toContain(m.library_collection_move_review_revision({ revision: 7 }));
      expect(html).toContain(m.library_collection_move_review_revision({ revision: 4 }));
      expect(html).toContain(m.library_collection_move_anchor_review({ page: 2, position: 3, title: 'Repeated work' }));
      expect(html).toContain(m.library_collection_move_confirm());
    }
  } finally {
    setLocale(previous, { reload: false });
  }
});

test('a failed reconciliation shows both unavailable sides and offers a reread', () => {
  const receipt = collectionTransferReceipt(review, 8, 5, 'unavailable');
  const previous = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      const html = renderToStaticMarkup(
        createElement(CollectionTransferReceiptPanel, {
          receipt,
          pending: false,
          headingRef: { current: null },
          onReread() {},
        }),
      );
      expect(html).toContain(m.library_collection_move_receipt_revisions({ source: 8, destination: 5 }));
      expect(html).toContain(m.library_collection_move_source_link({ title: 'Source shelf' }));
      expect(html).toContain(m.library_collection_move_destination_link({ title: 'Later shelf' }));
      expect(html).toContain(m.library_collection_move_read_current());
      expect(html).toContain(m.library_collection_move_receipt_source_unavailable());
      expect(html).toContain(m.library_collection_move_receipt_destination_unavailable());
    }
  } finally {
    setLocale(previous, { reload: false });
  }
});

test('receipt reread keeps a successful side and does not invent ready from one miss', () => {
  const receipt = collectionTransferReceipt(review, 8, 5, 'unavailable');
  const source = { id: 'source', revision: 9 };
  const destination = { id: 'dest', revision: 6 };
  const missingDestination = collectionTransferReceiptUpdate(receipt, source, undefined, true);
  expect(missingDestination).toEqual({
    ...receipt,
    sourceRevision: 9,
    sourceAdmitted: true,
    destinationAdmitted: false,
    membersAdmitted: false,
    state: 'unavailable',
  });
  expect(collectionTransferReceiptUpdate(receipt, source, { id: 'other', revision: 6 }, true)).toEqual(
    missingDestination,
  );
  expect(collectionTransferReceiptUpdate(receipt, undefined, destination, true)).toEqual({
    ...receipt,
    destinationRevision: 6,
    sourceAdmitted: false,
    destinationAdmitted: true,
    membersAdmitted: true,
    state: 'unavailable',
  });
  expect(collectionTransferReceiptUpdate(receipt, source, destination)).toEqual({
    ...receipt,
    sourceRevision: 9,
    destinationRevision: 6,
    sourceAdmitted: true,
    destinationAdmitted: true,
    membersAdmitted: false,
    state: 'unavailable',
  });
  expect(collectionTransferReceiptUpdate(receipt, source, destination, true)).toEqual({
    ...receipt,
    sourceRevision: 9,
    destinationRevision: 6,
    sourceAdmitted: true,
    destinationAdmitted: true,
    membersAdmitted: true,
    state: 'ready',
  });
});

test('confirmation readback requires a ready source page and a matching destination header', async () => {
  expect(collectionTransferMatchedSource('source', { id: 'source', memberState: 'unavailable' })).toBeUndefined();
  expect(collectionTransferMatchedSource('source', { id: 'source', revision: 9 })).toEqual({
    id: 'source',
    revision: 9,
  });
  expect(
    await collectionTransferDestinationRead('dest', Promise.resolve({ id: 'other', revision: 2 }), async () => ({
      members: [],
    })),
  ).toEqual({ destination: undefined, membersAdmitted: false });
  expect(
    await collectionTransferDestinationRead('dest', Promise.resolve({ id: 'dest', revision: 6 }), async () => {
      throw new Error('members unavailable');
    }),
  ).toEqual({ destination: { id: 'dest', revision: 6 }, membersAdmitted: false });
  expect(
    await collectionTransferDestinationRead('dest', Promise.resolve({ id: 'dest', revision: 6 }), async () => ({
      members: [],
    })),
  ).toEqual({ destination: { id: 'dest', revision: 6 }, membersAdmitted: true });
});
