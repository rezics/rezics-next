export type ReviewReaderExpectation = { subject: string; csrfFingerprint: string };
export type ReviewReaderProvenance = ReviewReaderExpectation;

export async function fingerprintReviewCsrf(token: string | null): Promise<string> {
  const input = new TextEncoder().encode(token === null ? 'null\u0000' : `token\u0000${token}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', input);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isReviewReaderExpectation(value: unknown): value is ReviewReaderExpectation {
  return (
    !!value &&
    typeof value === 'object' &&
    'subject' in value &&
    typeof value.subject === 'string' &&
    value.subject.length > 0 &&
    value.subject.length <= 256 &&
    'csrfFingerprint' in value &&
    typeof value.csrfFingerprint === 'string' &&
    /^[0-9a-f]{64}$/.test(value.csrfFingerprint)
  );
}

export function validateReviewReaderExpectation(value: unknown): ReviewReaderExpectation {
  if (!isReviewReaderExpectation(value)) throw new Error('Invalid review reader');
  return { subject: value.subject, csrfFingerprint: value.csrfFingerprint };
}

export function sameReviewReader(expected: ReviewReaderExpectation, actual: ReviewReaderProvenance | null) {
  return !!actual && expected.subject === actual.subject && expected.csrfFingerprint === actual.csrfFingerprint;
}

export async function preparedReviewReader(subject: string | undefined, csrfToken: string | null) {
  if (!subject) return null;
  return { subject, csrfFingerprint: await fingerprintReviewCsrf(csrfToken) };
}
