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
import { samePassage, sharedAddressLimit, sharedPublicationSources, sharedSourceLimit } from '../public-reference';
import { referenceBlock, visitReferenceNodes, writeReference, type ReferenceDraft } from '../reference-model';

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
  return { evidence: typeof evidence === 'string' && evidence.length <= sharedAddressLimit ? evidence : '' };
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
    requests.length > sharedSourceLimit ||
    requests.some((row) => !row.revisionId || !row.citation?.publicationId)
  )
    return null;
  const evidence = [requests.length, ...requests.map(sourceHref)].join('|');
  if (!sharedPublicationSources(evidence, locale)) return null;
  const query = new URLSearchParams({ evidence }).toString();
  return '/' + locale + '/knowledge/research?' + query;
}

export function sharedSources(input: string | undefined, locale: string): Source[] | null {
  if (input === undefined) return [];
  return sharedPublicationSources(input, locale)?.map((request) => ({ request, comment: '' })) ?? null;
}

export function duplicate(sources: Source[], request: KnowledgeReadRequest) {
  return sources.some(({ request: other }) => samePassage(other, request));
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
  const choices: { id: string; text: string; ordinal: number }[] = [];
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
    if (text) choices.push({ id, text, ordinal: choices.length + 1 });
  });
  return choices;
}

export type VersionCheck =
  | { state: 'unknown' }
  | { state: 'current'; document: KnowledgePublicDocument }
  | { state: 'different'; request: KnowledgeReadRequest; text?: string };

// Only check documents already admitted on this visit. A live read can also verify an
// exact citation if every coordinate matches. Otherwise the caller still reads the pin.
export async function checkVersions(rows: Source[]): Promise<VersionCheck[]> {
  const checks: VersionCheck[] = rows.map(() => ({ state: 'unknown' }));
  const documents = new Map<string, string>();
  for (const { document, request } of rows) if (document) documents.set(document.documentId, request.locale);
  await Promise.all(
    Array.from(documents, async ([documentId, locale]) => {
      const { document } = await checkSource({ request: { documentId, revisionId: null, locale }, comment: '' });
      if (!document) return;
      let choices: ReturnType<typeof passages> | undefined;
      for (const [index, row] of rows.entries()) {
        if (row.document?.documentId !== documentId) continue;
        const citation = row.request.citation;
        const blockId = citation?.blockId;
        if (document.revisionId === row.request.revisionId) {
          if (
            document.publicationId === citation?.publicationId &&
            document.sourceSha256 === citation.sha256 &&
            (!blockId || referenceBlock(document.body, blockId))
          )
            checks[index] = { state: 'current', document };
          continue;
        }
        if (blockId) choices ??= passages(document);
        const match = blockId ? choices?.find((p) => p.id === blockId) : undefined;
        checks[index] = {
          state: 'different',
          request: exactSource(document, locale, match?.id),
          ...(match ? { text: match.text } : {}),
        };
      }
    }),
  );
  return checks;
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
