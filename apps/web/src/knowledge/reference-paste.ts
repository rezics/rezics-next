import { parseFactCitation } from './fact-citation';
import { privateDocumentHref } from './private-knowledge';
import { documentTextOutsideSpoilers, type DocumentSnapshot, type DocumentNode } from '@rezics/document';
import { readingHref } from '../conversations/addresses';
import { locales } from '../paraglide/runtime.js';
import { knowledgeExactHref, knowledgeId, knowledgeLiveHref, parseKnowledgeExactCitation } from './public-read';
import type { ReferenceInspector } from './reference-read';
import { parseReferenceTarget, referenceBlock } from './reference-model';

export const referenceAddressLimit = 4096;

/** Only accept the public reader's canonical output, with or without this page's origin. */
function parsePastedReference(address: string, origin: string, kind: 'revision' | 'conversation' | 'document') {
  if (!address || address.length > referenceAddressLimit) return null;
  let url: URL;
  try {
    url = new URL(address, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || (url.protocol !== 'https:' && url.protocol !== 'http:')) return null;
  const parts = url.pathname.split('/');
  const locale = locales.find((candidate) => candidate === parts[1]);
  if (kind === 'conversation') {
    const target = parseReferenceTarget({
      kind,
      conversationId: parts[3],
      revisionId: url.searchParams.get('revisionId'),
      messageId: url.hash.slice('#message-'.length),
    });
    if (!locale || target?.kind !== 'conversation') return null;
    const canonical = readingHref(
      locale,
      { id: target.conversationId, revisionId: target.revisionId },
      target.messageId,
    );
    if (address !== canonical && address !== origin + canonical) return null;
    return { target, publicationId: undefined };
  }
  const documentId = knowledgeId(parts[4]);
  const revisionId = knowledgeId(url.searchParams.get('revisionId'));
  if (kind === 'document') {
    if (!locale || !documentId) return null;
    const canonical = knowledgeLiveHref(locale, documentId);
    if (address !== canonical && address !== origin + canonical) return null;
    return { target: { kind, documentId } as const, publicationId: undefined };
  }
  const citation = parseKnowledgeExactCitation(
    url.searchParams.get('sha256'),
    url.searchParams.get('blockId') ?? undefined,
    url.searchParams.get('publicationId') ?? undefined,
  );
  if (!locale || !documentId || !revisionId || !citation) return null;
  // Compare the original string so URL normalization cannot hide credentials, extra keys or path traversal.
  const canonical = knowledgeExactHref(locale, documentId, revisionId, citation);
  if (address !== canonical && address !== origin + canonical) return null;
  if (citation.blockId && /[\u0000-\u001f\u007f]/u.test(citation.blockId)) return null;

  // Publication identity belongs to reading. A managed target pins the source revision and optional block.
  const target = parseReferenceTarget({
    kind: 'revision',
    documentId,
    revisionId,
    sha256: citation.sha256,
    ...(citation.blockId === undefined ? {} : { blockId: citation.blockId }),
  });
  return target?.kind === 'revision' ? { target, publicationId: citation.publicationId } : null;
}

/** A private notebook address is only accepted by the explicit repair and private inspection flows. */
export function privateDocumentLink(address: string, origin: string) {
  if (!address || address.length > referenceAddressLimit) return null;
  const path = address.startsWith(origin + '/') ? address.slice(origin.length) : address;
  const parts = path.split('/');
  const locale = locales.find((entry) => entry === parts[1]);
  const notebookId = knowledgeId(parts[4]);
  const documentId = knowledgeId(parts[6]);
  if (!locale || !notebookId || !documentId || path !== privateDocumentHref(locale, notebookId, documentId))
    return null;
  return { notebookId, documentId };
}

export function replacementLink(address: string, origin: string) {
  const local = privateDocumentLink(address, origin);
  if (local)
    return {
      target: { kind: 'document' as const, documentId: local.documentId },
      notebookId: local.notebookId,
      publicationId: undefined,
    };
  const publicLink =
    parsePastedReference(address, origin, 'document') ?? parsePastedReference(address, origin, 'revision');
  if (!publicLink || publicLink.target.kind === 'conversation') return null;
  return { target: publicLink.target, notebookId: null, publicationId: publicLink.publicationId };
}

/** Bind Global facts to this notebook Subject. Publication citations can be about another Subject. */
export function citationSource(value: unknown, subjectId?: unknown) {
  const fact = parseFactCitation(value);
  if (fact && typeof value === 'string') return fact.subjectId === subjectId ? value : undefined;
  if (typeof value !== 'string' || !value.startsWith('/')) return;
  const parsed = parsePastedReference(value, 'https://rezics.invalid', 'revision');
  return parsed?.publicationId ? value : undefined;
}

export function inspectedPassage(body: DocumentSnapshot, block: DocumentNode | null) {
  return block && ['paragraph', 'heading', 'codeBlock'].includes(block.type)
    ? documentTextOutsideSpoilers({ ...body, doc: { type: 'doc', content: [block] } }).join(' … ')
    : '';
}

export async function inspectPastedReference(
  address: string,
  origin: string,
  locale: string,
  inspect: ReferenceInspector,
  kind: 'revision' | 'conversation' | 'document' = 'revision',
) {
  const parsed = parsePastedReference(address, origin, kind);
  if (!parsed) return { state: 'invalid' } as const;
  const { target, publicationId } = parsed;
  try {
    const result = await inspect({ target, locale, notebookId: null });
    if (target.kind === 'conversation') {
      if (
        result.state === 'turn' &&
        result.target.conversationId === target.conversationId &&
        result.target.revisionId === target.revisionId &&
        result.target.messageId === target.messageId
      )
        return { state: 'ready', target, turn: result } as const;
      return { state: 'unavailable' } as const;
    }
    if (result.state !== 'ready') return { state: 'unavailable' } as const;
    if (target.kind === 'document') {
      if (result.documentId !== target.documentId || result.mediaSelection?.representation === 'authoring')
        return { state: 'unavailable' } as const;
      return { state: 'ready', target, title: result.title } as const;
    }
    const block = target.blockId === undefined ? null : referenceBlock(result.body, target.blockId);
    if (
      result.documentId === target.documentId &&
      result.revisionId === target.revisionId &&
      result.sha256 === target.sha256 &&
      (target.blockId === undefined || block) &&
      (publicationId === undefined ||
        (result.mediaSelection?.representation === 'public' && result.mediaSelection.publicationId === publicationId))
    ) {
      const excerpt = inspectedPassage(result.body, block);
      return { state: 'ready', target, title: result.title, ...(excerpt ? { excerpt } : {}) } as const;
    }
  } catch {
    // A failed public read cannot authorize a different revision or a private lookup.
  }
  return { state: 'unavailable' } as const;
}
