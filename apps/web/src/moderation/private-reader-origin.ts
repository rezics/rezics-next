import { requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';

/** Identity of the authenticated reader, never command authority or a credential. */
export type PrivateReaderOrigin = { subject: string; csrfFingerprint: string };

export async function privateReaderFingerprint(token: string | null): Promise<string> {
  const input = token === null ? 'null\u0000' : `token\u0000${token}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Narrow a follow-up to its previous server origin. This grants no authority to read. */
export async function privateReaderHeaders(origin: PrivateReaderOrigin, scope: string) {
  const visit = await privateReaderFingerprint(
    JSON.stringify(['moderation-read', scope, origin.subject, origin.csrfFingerprint]),
  );
  return { 'X-Moderation-Visit': visit };
}

/** Call after the single preparation, with the exact authorization used for the native read. */
export async function preparedPrivateReaderOrigin(
  request: Request,
  authorization: string | null,
  scope?: string,
): Promise<PrivateReaderOrigin | null> {
  const subject = sessionSubject(request);
  if (!authorization || authorization !== viewerCredential(request) || !subject) return null;
  const origin = { subject, csrfFingerprint: await privateReaderFingerprint(requestCsrfToken(request)) };
  const expected = request.headers.get('X-Moderation-Visit');
  if (
    expected !== null &&
    (!scope ||
      request.headers.has('authorization') ||
      expected !== (await privateReaderHeaders(origin, scope))['X-Moderation-Visit'])
  )
    return null;
  return origin;
}

export function samePrivateReader(
  a: PrivateReaderOrigin | null | undefined,
  b: PrivateReaderOrigin | null | undefined,
) {
  return !!a && !!b && a.subject === b.subject && a.csrfFingerprint === b.csrfFingerprint;
}
