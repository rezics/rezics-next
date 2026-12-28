import { samePassage, type KnowledgeReadRequest } from '../public-address';
import type { KnowledgeReference } from '../reference-model';
import { checkSource, checkVersions, exactSource, passages, sourceHref, type Source } from './evidence';

export type CitationOrigin = {
  request: KnowledgeReadRequest;
  role: KnowledgeReference['role'];
  title: string;
  text?: string | undefined;
};

function addresses(reference: KnowledgeReference, destination: KnowledgeReadRequest) {
  const target = reference.target;
  return (
    target?.kind === 'revision' &&
    samePassage(destination, {
      documentId: target.documentId,
      revisionId: target.revisionId,
      citation: target,
    }) &&
    target.sha256 === destination.citation?.sha256
  );
}

// The comparison only claims an edge between the selected attachments, not
// between other passages from the same papers or a different publication.
export function citationRoles(from: Source, to: Source) {
  const roles = new Set<KnowledgeReference['role']>();
  if (from.document && to.document) {
    for (const ref of from.document.references ?? []) {
      if (ref.sourceBlockId === from.request.citation?.blockId && addresses(ref, to.request)) roles.add(ref.role);
    }
  }
  return roles;
}

async function checkOrigin(request: KnowledgeReadRequest, destination: KnowledgeReadRequest) {
  const { document } = await checkSource({ request, comment: '' });
  if (!document) return null;
  const matches = document.references?.filter((ref) => addresses(ref, destination)) ?? [];
  const text = new Map(passages(document).map((p) => [p.id, p.text]));
  return matches.map(({ role, sourceBlockId }) => ({
    role,
    title: document.title,
    request: exactSource(document, request.locale, sourceBlockId),
    text: sourceBlockId ? text.get(sourceBlockId) : undefined,
  }));
}

// Only revisit the immediately preceding level. Group multiple selections
// of one publication before checking all its disclosed attachment points.
export async function checkCitation(source: Source, previous: KnowledgeReadRequest | undefined, roots: Source[]) {
  const candidates = previous
    ? [previous]
    : roots.flatMap(({ document, request }) =>
        document?.references?.some((ref) => addresses(ref, source.request))
          ? [exactSource(document, request.locale)]
          : [],
      );
  const distinct = new Map(candidates.map((request) => [sourceHref(request), request]));
  const [checked, versions] = await Promise.all([
    Promise.all(Array.from(distinct.values(), (request) => checkOrigin(request, source.request))),
    checkVersions([source]),
  ]);
  return {
    origins: checked.flatMap((group) => group ?? []),
    incomplete: checked.some((group) => !group?.length),
    version: versions[0]!,
  };
}

export type CitationCheck = Awaited<ReturnType<typeof checkCitation>>;
