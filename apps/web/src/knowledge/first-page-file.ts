import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import {
  documentChecklist,
  documentTextWithoutSpoilers,
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentNode,
} from '@rezics/document';
import { hostedImportLimits as limits } from '../studio/hosted-import-archive';
import { safeLink } from '../threads/portable-writing';
import type { MemoDestination } from './memo-text-file';
import { isKnowledgeId, type KnowledgePrivateHead } from './private-knowledge';
import { admitReferenceManifest, componentReferenceId, type ReferenceDraft } from './reference-model';

export type PageWriting = Pick<KnowledgePrivateHead, 'title' | 'language' | 'licence' | 'subjectIds'> & ReferenceDraft;
const format = 'rezics-unfinished-page-v1';
export const pageFilename = 'rezics-unfinished-page.json';
const fields = ['format', 'accountId', 'createdAt', 'title', 'language', 'licence', 'subjectIds', 'references', 'body'];
const line = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && !/[\u0000\r\n]/u.test(value);

// A file can describe one new page. It cannot choose a notebook, restore a command or grant access.
// Check references against this body, without resolving any link or loading resources from the file.
function inspect(bytes: Uint8Array, viewer: string) {
  const raw = parseCatalogueJson(bytes, limits.documentBytes);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const input = raw as Record<string, unknown>;
  const { accountId, createdAt, title, language, licence, subjectIds } = input;
  if (
    input.format !== format ||
    !isKnowledgeId(accountId) ||
    accountId !== viewer ||
    Object.keys(input).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(input, key)) ||
    typeof createdAt !== 'string' ||
    new Date(createdAt).toISOString() !== createdAt ||
    !line(title, 512) ||
    !(language === null || line(language, 64)) ||
    !line(licence, 128) ||
    !Array.isArray(subjectIds) ||
    subjectIds.length > 64 ||
    !subjectIds.every(isKnowledgeId) ||
    new Set(subjectIds).size !== subjectIds.length ||
    !Array.isArray(input.references)
  )
    return;
  const snapshot = parseDocument(input.body);
  if (snapshot.profile !== 'blocks') return;
  const links: MemoDestination[] = [];
  let count = 0;
  let hidden = false;
  function visit(node: DocumentNode, depth: number): DocumentNode {
    if (
      ++count > limits.documentNodes ||
      depth > limits.documentDepth ||
      node.type === 'image' ||
      node.type === 'media' ||
      node.type === 'mention' ||
      ((node.type === 'extensionBlock' || node.type === 'extensionInline') && !componentReferenceId(node))
    )
      throw new TypeError('Unsupported page block');
    const marks = node.marks?.map((mark) => {
      if (mark.type === 'spoiler') hidden = true;
      if (mark.type !== 'link') return mark;
      const href = mark.attrs?.href;
      if (
        node.type !== 'text' ||
        !node.text?.trim() ||
        typeof href !== 'string' ||
        !/^(https?:\/\/|mailto:)/iu.test(href) ||
        /[\p{Cf}\p{Cc}]/u.test(href) ||
        !safeLink(href) ||
        links.length >= 256
      )
        throw new TypeError('Unsupported page link');
      links.push({ label: node.text, href });
      // Never restore a file-supplied browsing context, tooltip or CSS class.
      return { type: 'link', attrs: { href } };
    });
    return {
      ...node,
      ...(marks && { marks }),
      ...(node.content && { content: node.content.map((child) => visit(child, depth + 1)) }),
    };
  }
  const body = normalizeDocument({ ...snapshot, doc: visit(snapshot.doc, 0) });
  const references = admitReferenceManifest(body, input.references);
  if (!references || new TextEncoder().encode(serializeDocument(body)).byteLength > limits.documentBytes) return;
  const writing: PageWriting = { title, language, licence, subjectIds, body, references };
  const text = documentTextWithoutSpoilers(body).trim();
  return { writing, createdAt, links, hidden, text, tasks: documentChecklist(body.doc) };
}

export type PageReview = NonNullable<ReturnType<typeof inspect>>;

export async function openPageFile(file: File, viewer: string) {
  if (file.size > limits.documentBytes) return;
  try {
    return inspect(new Uint8Array(await file.arrayBuffer()), viewer);
  } catch {
    return;
  }
}

export function preparePageFile(draft: PageWriting, viewer: string) {
  try {
    const createdAt = new Date().toISOString();
    const encode = ({ title, language, licence, subjectIds, body, references }: PageWriting) =>
      JSON.stringify({ format, accountId: viewer, createdAt, title, language, licence, subjectIds, body, references });
    const encoder = new TextEncoder();
    const review = inspect(encoder.encode(encode(draft)), viewer);
    if (!review) return;
    const json = encode(review.writing);
    if (encoder.encode(json).length > limits.documentBytes) return;
    return { review, json };
  } catch {
    return;
  }
}
