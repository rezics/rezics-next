import { privateDocumentHref } from './private-knowledge';
import { documentTextOutsideSpoilers, type DocumentSnapshot, type DocumentNode } from '@rezics/document';
import { locales } from '../paraglide/runtime.js';
import { browserPublicOrigin } from '../shell/origin';
import { knowledgeId } from './public-address';
import { parsePastedReference, referenceAddressLimit } from './public-reference';
import type { ReferenceInspector } from './reference-read';
import { referenceBlock } from './reference-model';
export { citationSource, referenceAddressLimit } from './public-reference';

/** Select a trusted base without normalizing the input. The reader must still reproduce the literal address. */
export function publicPasteOrigin(address: string) {
  const site = window.location.origin;
  return address.startsWith(site + '/') ? site : browserPublicOrigin();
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

export function replacementLink(address: string, site: string, publicOrigin = site) {
  const local = privateDocumentLink(address, site);
  if (local)
    return {
      target: { kind: 'document' as const, documentId: local.documentId },
      notebookId: local.notebookId,
      publicationId: undefined,
    };
  const publicLink =
    parsePastedReference(address, publicOrigin, 'document') ?? parsePastedReference(address, publicOrigin, 'revision');
  if (!publicLink || publicLink.target.kind === 'conversation') return null;
  return { target: publicLink.target, notebookId: null, publicationId: publicLink.publicationId };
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
