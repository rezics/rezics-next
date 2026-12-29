/** Wire header names are shared with the pure public operation contract. */
export { IDEMPOTENCY_HEADER, SESSION_HEADER } from '@rezics/operations/protocol';

/** A Book Detail scheduling hint for the listener that served the anonymous continuation. */
export const BOOK_DETAIL_ADMISSION_HEADER = 'x-rezics-book-detail-admission';
