import type { SelectedFact } from '@rezics/composition';
import { readingHref } from '../conversations/addresses';
import { locales } from '../paraglide/runtime.js';
import { chapterSource } from './chapter-source';
import { factCitation, parseFactCitation } from './fact-citation';
import {
  knowledgeExactHref,
  knowledgeId,
  knowledgeIdPattern,
  knowledgeLiveHref,
  parseKnowledgeExactCitation,
  samePassage,
  sharedSourceLimit,
  type KnowledgeReadRequest,
} from './public-address';
import { parseReferenceTarget } from './reference-model';

export const referenceAddressLimit = 4096;

/** Only accept the public reader's canonical output, with or without this page's origin. */
export function parsePastedReference(address: string, origin: string, kind: 'revision' | 'conversation' | 'document') {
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

/** Keep the anonymous reading's exact locators. A member refresh can reveal additional facts. */
export function publicFactNotes(selections: readonly SelectedFact[]) {
  const citations = new Set<string>();
  for (const selection of selections) citations.add(factCitation(selection));

  return function cite<T>(target: SelectedFact, note: (subjectId: string, citation: string) => T) {
    const citation = factCitation(target);
    return citations.has(citation) ? note(target.subjectId, citation) : null;
  };
}

/** Bind Global facts to this notebook Subject. Publication citations can be about another Subject. */
export function citationSource(value: unknown, subjectId?: unknown) {
  const fact = parseFactCitation(value);
  if (fact && typeof value === 'string') return fact.subjectId === subjectId ? value : undefined;
  if (typeof value !== 'string' || !value.startsWith('/')) return;
  const parsed = parsePastedReference(value, 'https://rezics.invalid', 'revision');
  return parsed?.publicationId ? value : undefined;
}

export type PublicNoteStart = { subjectId?: string; chapter?: string; citation?: string } | { destination: 'notebook' };

/** The editor and a product exit admit the same public source. Notebook locations stay in the editor. */
export function publicNoteStart(search: Record<string, unknown>): PublicNoteStart | null {
  const keys = Object.keys(search);
  if (keys.length === 1 && search.destination === 'notebook') return { destination: 'notebook' };
  if (keys.some((key) => key !== 'chapter' && key !== 'subjectId' && key !== 'citation')) return null;
  const subjectId =
    typeof search.subjectId === 'string' && knowledgeIdPattern.test(search.subjectId) ? search.subjectId : undefined;
  if ('subjectId' in search && !subjectId) return null;
  if ('citation' in search) {
    const citation = citationSource(search.citation, subjectId);
    return keys.length === 2 && citation && subjectId ? { subjectId, citation } : null;
  }
  const chapter = chapterSource(search.chapter);
  if ('chapter' in search && !chapter) return null;
  return { ...(subjectId ? { subjectId } : {}), ...(chapter ? { chapter } : {}) };
}

export { samePassage, sharedSourceLimit };
export const sharedAddressLimit = 6400;

/** Read one exact public path. The reader still checks whether the publication is available. */
export function publicationSource(link: string, locale: string) {
  if (!link.startsWith('/')) return null;
  const reference = parsePastedReference(link, 'https://rezics.invalid', 'revision');
  if (!reference?.publicationId || reference.target.kind !== 'revision') return null;
  const { documentId, revisionId, blockId, sha256 } = reference.target;
  return {
    documentId,
    revisionId,
    locale,
    citation: { sha256, publicationId: reference.publicationId, ...(blockId ? { blockId } : {}) },
  };
}

/** Research shares complete public citation sets. Reject truncation, repeated passages and workspace fields. */
export function sharedPublicationSources(evidence: string, locale: string): KnowledgeReadRequest[] | null {
  if (evidence.length > sharedAddressLimit || new URLSearchParams({ evidence }).toString().length > sharedAddressLimit)
    return null;
  const [count, ...links] = evidence.split('|');
  if (!links.length || links.length > sharedSourceLimit || count !== String(links.length)) return null;
  const sources: KnowledgeReadRequest[] = [];
  for (const link of links) {
    const request = publicationSource(link, locale);
    if (!request) return null;
    if (sources.some((other) => samePassage(other, request))) return null;
    sources.push(request);
  }
  return sources;
}
