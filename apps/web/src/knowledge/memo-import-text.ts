import {
  documentText,
  fromPlainText,
  normalizeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { HostedImportError, hostedImportLimits as limits, readUtf8 } from '../studio/hosted-import-archive';

export function inert(node: DocumentNode, depth = 0): boolean {
  return (
    depth <= limits.documentDepth &&
    node.type !== 'mention' &&
    !node.marks?.some((mark) => mark.type === 'link') &&
    (!node.content || node.content.every((child) => inert(child, depth + 1)))
  );
}

export function readMemoText(
  bytes: Uint8Array<ArrayBuffer>,
  markdown?: (text: string) => DocumentSnapshot | undefined,
) {
  if (bytes.length > limits.sourceBytes) throw new HostedImportError('limit');
  const text = readUtf8(bytes);
  if (text.includes('\0')) throw new HostedImportError('invalid');
  if (!text.trim()) return null;
  if (text.split(/\r\n?|\n/u, 10001).length > 10000) throw new HostedImportError('limit');
  return markdown?.(text) ?? fromPlainText(text);
}

/** Preserve whitespace for a lossless TXT check. Only overlap review uses trimmed text. */
export function admitMemoBody(body: DocumentSnapshot, previousBytes: number) {
  const text = documentText(body);
  if (body.profile !== 'text' || !text.trim() || text.includes('\0') || !inert(body.doc))
    throw new HostedImportError('invalid');
  // Count normalized bytes without retaining a visitor draft in the canonical storage cache.
  const byteLength = new TextEncoder().encode(JSON.stringify(normalizeDocument(body))).length;
  if (byteLength > limits.documentBytes || previousBytes + byteLength > limits.expandedBytes)
    throw new HostedImportError('limit');
  return { text, byteLength };
}

/** Hidden whitespace and annotated runs can carry a destination even if plain text looks identical. */
export function hasMemoSpoiler(node: DocumentNode): boolean {
  return !!node.marks?.some((mark) => mark.type === 'spoiler') || !!node.content?.some(hasMemoSpoiler);
}
