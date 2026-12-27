import { fromPlainText } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { knowledgeVisitHref, parseKnowledgeDiscoveryReturnPath } from '../discovery-visit';
import {
  knowledgeExactHref,
  knowledgeId,
  readKnowledgeDocument,
  type KnowledgePublicDocument,
  type KnowledgeReadRequest,
} from '../public-read';
import { inspectedPassage, referenceAddressLimit, replacementLink } from '../reference-paste';
import { visitReferenceNodes, writeReference, type ReferenceDraft } from '../reference-model';

export const sourceLimit = 4;
const addressLimit = 6400;
const localOrigin = 'https://rezics.invalid';
export type Finding = 'supports' | 'challenges' | 'unclear';
export type Source = {
  request: KnowledgeReadRequest;
  document?: KnowledgePublicDocument;
  failure?: 'missing' | 'interrupted';
  finding?: Finding;
  comment: string;
};

export function researchSearch(input: Record<string, unknown>): { evidence?: string } {
  if (input.evidence === undefined) return {};
  const evidence = input.evidence;
  return { evidence: typeof evidence === 'string' && evidence.length <= addressLimit ? evidence : '' };
}

export function publicSource(raw: string, origin: string, locale: string): KnowledgeReadRequest | null {
  if (!raw || raw.length > referenceAddressLimit) return null;
  const path = raw.startsWith(origin + '/') ? raw.slice(origin.length) : raw;
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('#')) return null;
  const [citation, returning, extra] = path.split(/[?&]returnTo=/);
  if (extra !== undefined || !citation) return null;
  const source = sourceRequest(citation, locale);
  if (!source || returning === undefined) return source;
  const from = locales.find((candidate) => candidate === path.split('/')[1]);
  const subject = new URLSearchParams('returnTo=' + returning);
  const visit = from && parseKnowledgeDiscoveryReturnPath(subject.get('returnTo'), from);
  return visit && knowledgeVisitHref(citation, visit) === path ? source : null;
}

function sourceRequest(citation: string, locale: string): KnowledgeReadRequest | null {
  // Older public revision links pin the revision but omit its digest. Admit the
  // document before treating one as a source. Never emit an unverified address.
  const parts = citation.split('/');
  const language = locales.find((candidate) => candidate === parts[1]);
  const bareRevision = knowledgeId(citation.split('?revisionId=')[1]);
  const bareDocument = knowledgeId(parts[4]?.split('?')[0]);
  if (language && bareDocument && bareRevision && citation === knowledgeExactHref(language, bareDocument, bareRevision))
    return { locale, documentId: bareDocument, revisionId: bareRevision };
  const parsed = replacementLink(citation, localOrigin);
  if (!parsed || parsed.notebookId !== null) return null;
  const { target, publicationId } = parsed;
  if (target.kind === 'document') return { documentId: target.documentId, revisionId: null, locale };
  if (target.kind !== 'revision') return null;
  const { documentId, revisionId, sha256, blockId } = target;
  return {
    documentId,
    revisionId,
    locale,
    citation: { sha256, ...(blockId ? { blockId } : {}), ...(publicationId ? { publicationId } : {}) },
  };
}

export function exactSource(doc: KnowledgePublicDocument, locale: string, blockId?: string): KnowledgeReadRequest {
  return {
    documentId: doc.documentId,
    revisionId: doc.revisionId,
    locale,
    citation: { sha256: doc.sourceSha256, publicationId: doc.publicationId, ...(blockId ? { blockId } : {}) },
  };
}

export function sourceHref({ locale, documentId, revisionId, citation }: KnowledgeReadRequest) {
  return knowledgeExactHref(locale, documentId, revisionId!, citation);
}

// Only complete, canonical publication citations can drive reads from an incoming link.
// Include a count so a link cut at an entry boundary cannot silently become a smaller set.
export function researchHref(locale: string, requests: readonly KnowledgeReadRequest[]) {
  if (
    !requests.length ||
    requests.length > sourceLimit ||
    requests.some((row) => !row.revisionId || !row.citation?.publicationId)
  )
    return null;
  const links = requests.map(sourceHref);
  if (new Set(links).size !== links.length) return null;
  const evidence = [requests.length, ...links].join('|');
  const query = new URLSearchParams({ evidence }).toString();
  if (query.length > addressLimit) return null;
  return '/' + locale + '/knowledge/research?' + query;
}

export function sharedSources(input: string | undefined, locale: string) {
  if (input === undefined) return [];
  const [count, ...links] = input.split('|');
  if (!links.length || links.length > sourceLimit || String(links.length) !== count) return null;
  const sources: Source[] = [];
  for (const link of links) {
    if (!link.startsWith('/') || link.includes('&returnTo=')) return null;
    const request = publicSource(link, localOrigin, locale);
    if (!request?.revisionId || !request.citation?.publicationId || duplicate(sources, request)) return null;
    sources.push({ request, comment: '' });
  }
  return sources;
}

export function duplicate(sources: Source[], request: KnowledgeReadRequest) {
  return sources.some(
    ({ request: other }) =>
      other.documentId === request.documentId &&
      other.revisionId === request.revisionId &&
      other.citation?.blockId === request.citation?.blockId,
  );
}

export async function checkSource({ request, comment, finding }: Source): Promise<Source> {
  const source = { request, comment, ...(finding ? { finding } : {}) };
  try {
    const read = await readKnowledgeDocument({ data: request });
    if (read.state === 'ready')
      return {
        ...source,
        document: read.document,
        request: exactSource(read.document, request.locale, request.citation?.blockId),
      };
    if (read.state === 'denied' || read.state === 'not-found') return { ...source, failure: 'missing' };
  } catch {
    // No fallback to a live, authenticated or different publication.
  }
  return { ...source, failure: 'interrupted' };
}

export function passages(document: KnowledgePublicDocument) {
  const choices: { id: string; text: string }[] = [];
  visitReferenceNodes(document.body.doc, (node) => {
    const id = node.attrs?.id;
    if (
      typeof id !== 'string' ||
      !id ||
      id.length > 256 ||
      /[\u0000-\u001f\u007f]/u.test(id) ||
      !['heading', 'paragraph', 'codeBlock'].includes(node.type)
    )
      return;
    const text = inspectedPassage(document.body, node).trim();
    if (text) choices.push({ id, text });
  });
  return choices;
}

// Attach each managed citation to the researcher's own assessment. No copied report bytes,
// notebook identifiers, publication metadata or generated conclusions in the note.
export function researchDraft(claim: string, conclusion: string, sources: Source[], labels: Record<Finding, string>) {
  const lines = sources.map(({ comment, finding }) => [labels[finding!], comment.trim()].filter(Boolean).join(' — '));
  const body = fromPlainText([...lines, conclusion.trim()].join('\n\n'), 'blocks');
  let draft: ReferenceDraft = { body, references: [] };
  let start = 0;
  for (const [index, { request, document }] of sources.entries()) {
    const { documentId, revisionId, sourceSha256 } = document!;
    const blockId = request.citation?.blockId;
    const sourceBlockId = body.doc.content![start]!.attrs!.id as string;
    draft = writeReference(
      draft,
      {
        id: crypto.randomUUID(),
        sourceBlockId,
        role: 'cites',
        target: { kind: 'revision', documentId, revisionId, sha256: sourceSha256, ...(blockId ? { blockId } : {}) },
      },
      blockId ? m.knowledge_public_compare_passage() : m.knowledge_reference_whole(),
    );
    start += lines[index]!.split(/\r\n?|\n/).length + 1;
  }
  return { title: claim.trim(), ...draft };
}
