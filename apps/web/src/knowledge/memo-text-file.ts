import { catalogueBytes, parseCatalogueJson } from '@rezics/definitions/catalogue';
import {
  documentText,
  normalizeDocument,
  parseDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { hostedImportLimits as limits, HostedImportError } from '../studio/hosted-import-archive';
import { safeLink } from '../threads/portable-writing';
import { admitMemoBody, hasMemoSpoiler } from './memo-import-text';
import type { VisitorMemoCopy } from './memo-visitor-export';

export type MemoDestination = { label: string; href: string };
export type MemoLinks = { destinations: MemoDestination[]; body: DocumentSnapshot; concealed: boolean };

/** Only labelled web and email addresses can travel. Never inherit a target, CSS class or tooltip. */
function project(source: DocumentSnapshot, mode: 'links' | 'labels' | 'revealed') {
  if (source.profile !== 'text') throw new HostedImportError('invalid');
  const destinations: MemoDestination[] = [];
  let omitted = 0;
  let mentions = 0;
  let nodes = 0;
  function visit(node: DocumentNode, depth: number): DocumentNode {
    if (++nodes > limits.documentNodes || depth > limits.documentDepth) throw new HostedImportError('limit');
    const marks = node.marks?.flatMap((mark) => {
      if (mode === 'revealed' && mark.type === 'spoiler') return [];
      if (mark.type !== 'link') return [mark];
      const href = mark.attrs?.href;
      if (
        node.type !== 'text' ||
        !node.text?.trim() ||
        typeof href !== 'string' ||
        !/^(https?:\/\/|mailto:)/iu.test(href) ||
        /[\p{Cf}\p{Cc}]/u.test(href) ||
        !safeLink(href)
      ) {
        omitted++;
        return [];
      }
      destinations.push({ label: node.text, href });
      return mode === 'links' ? [{ type: 'link', attrs: { href } }] : [];
    });
    if (node.type === 'mention') {
      mentions++;
      return { type: 'text', text: '@', ...(marks?.length ? { marks } : {}) };
    }
    return {
      ...node,
      ...(node.attrs?.id ? { attrs: { ...node.attrs, id: crypto.randomUUID() } } : {}),
      ...(marks ? { marks } : {}),
      ...(node.content ? { content: node.content.map((child) => visit(child, depth + 1)) } : {}),
    };
  }
  const body = normalizeDocument({ ...source, doc: visit(source.doc, 0) });
  return { body, destinations, omitted, mentions };
}

/** One standalone Text snapshot. Files with account identities or inadmissible links fail closed. */
export function readMemoDocument(value: unknown, bytes: number) {
  if (bytes > limits.sourceBytes) throw new HostedImportError('limit');
  const linked = project(parseDocument(value), 'links');
  if (linked.omitted || linked.mentions) throw new HostedImportError('invalid');
  const { body, destinations } = linked;
  if (new TextEncoder().encode(JSON.stringify(body)).length > limits.documentBytes)
    throw new HostedImportError('limit');
  const preview = destinations.length ? project(body, 'labels').body : body;
  admitMemoBody(preview, 0);
  const links: MemoLinks | undefined = destinations.length
    ? { body, destinations, concealed: hasMemoSpoiler(body.doc) }
    : undefined;
  return { preview, links };
}

// Unit IDs are the only intentional difference between the file and the recovered Text.
function structure(body: DocumentSnapshot) {
  return JSON.stringify(body, (key, value) => (key === 'id' ? undefined : value));
}

/** Run the same strict byte decoder and private admission before offering this file. */
export function visitorDocument(draft: DocumentSnapshot, includeLinks: boolean) {
  try {
    const copy = project(draft, includeLinks ? 'links' : 'labels');
    const bytes = new Uint8Array(catalogueBytes(copy.body));
    const read = readMemoDocument(parseCatalogueJson(bytes, limits.sourceBytes), bytes.length);
    const recovered = read.links?.body ?? read.preview;
    if (documentText(recovered) !== documentText(draft) || structure(recovered) !== structure(copy.body)) return null;
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
    const file: VisitorMemoCopy = {
      state: 'ready',
      text: new TextDecoder().decode(bytes),
      bytes,
      filename: `note-${stamp}Z.rezics.json`,
      mediaType: 'application/json',
    };
    // The visitor has already approved revealing this revision. Keep spoiler marks in the file.
    const preview = hasMemoSpoiler(read.preview.doc) ? project(read.preview, 'revealed').body : read.preview;
    return { destinations: copy.destinations, omitted: copy.omitted, mentions: copy.mentions, preview, file };
  } catch {
    return null;
  }
}
