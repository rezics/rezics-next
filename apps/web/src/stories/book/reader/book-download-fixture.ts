import { fromPlainText, serializeDocument } from '@rezics/document';
import type { OfflineHostedBookManifest } from '../../../books/reader/offline-source';

export const downloadId = (index: number) => `01800000-0000-7000-8000-${String(index).padStart(12, '0')}`;
export const originalFixtureText = 'A paper lantern waits for the first boat beyond the headland.';

/** Original test text deliberately marked CC0. This record exercises the receiver, not native rights issuance. */
export async function chapterDownload(
  snapshot = fromPlainText(originalFixtureText),
  bytes = new TextEncoder().encode(serializeDocument(snapshot)),
): Promise<OfflineHostedBookManifest> {
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  return {
    version: 1,
    permission: 'retain-offline',
    locale: 'en',
    publicationTitle: 'Headland',
    resolution: {
      kind: 'publication',
      catalogueId: downloadId(1),
      revisionId: downloadId(2),
      sourceRevisionId: downloadId(3),
      selectedLanguage: 'en',
      occurrence: {
        kind: 'chapter',
        availability: 'available',
        occurrenceId: downloadId(4),
        parentId: downloadId(5),
        position: 0,
        title: 'The first boat',
        selectedLanguage: 'en',
        target: { threadId: downloadId(6), postId: downloadId(7), revisionId: downloadId(8), sha256 },
      },
      document: {
        encoding: 'base64',
        canonicalBytes: btoa(String.fromCharCode(...bytes)),
        authorId: downloadId(9),
        sha256,
        licence: 'CC0-1.0',
      },
    },
  };
}
