import { serializeDocument, type DocumentSnapshot } from '@rezics/document';

/** Native Post and manuscript digests cover the canonical document bytes. */
export async function editionDocumentDigest(body: DocumentSnapshot): Promise<string> {
  const bytes = new TextEncoder().encode(serializeDocument(body));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
