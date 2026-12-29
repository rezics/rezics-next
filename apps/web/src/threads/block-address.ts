// Document block IDs have at most 256 code points. A supplementary character takes two UTF-16
// units in the decoded search value and up to four UTF-8 bytes.
export const maxBlockLength = 256;

export function isDocumentBlockId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 2 * maxBlockLength &&
    value.isWellFormed() &&
    Array.from(value).length <= maxBlockLength
  );
}

// A conversation link is limited to 2048 characters. A percent-encoded block can exceed
// that on its own. A base64url block takes at most 1366 characters, even for 256 emoji.
export const maxFragmentBlock = Math.ceil((maxBlockLength * 4 * 4) / 3);
export function blockToken(occurrenceId: string) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(occurrenceId)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/u, '');
}

export function blockFromToken(token: string): string | undefined {
  if (!token || token.length > maxFragmentBlock || !/^[a-zA-Z0-9_-]+$/u.test(token)) return;
  try {
    const bytes = atob(token.replaceAll('-', '+').replaceAll('_', '/'));
    const occurrenceId = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      Uint8Array.from(bytes, (character) => character.charCodeAt(0)),
    );
    if (isDocumentBlockId(occurrenceId) && blockToken(occurrenceId) === token) return occurrenceId;
  } catch {
    return;
  }
}
