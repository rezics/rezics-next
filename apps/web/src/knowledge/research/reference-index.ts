import { componentReferenceId, visitReferenceNodes, type KnowledgeReference } from '../reference-model';
import type { KnowledgeReadRequest } from '../public-read';
import { exactSource, passages, sourceHref, type Source } from './evidence';

type Occurrence = {
  title: string;
  origin: KnowledgeReadRequest;
  label: string;
  role: KnowledgeReference['role'];
  text?: string | undefined;
};

export type ReferenceGroup = {
  key: string;
  request: KnowledgeReadRequest | null;
  occurrences: Occurrence[];
  revisions: Set<string>;
};

// Two selected passages of one paper expose the same manifest. Count a revision once,
// but preserve every attachment, even when labels or roles differ.
export function referenceIndex(sources: Source[]) {
  const seen = new Set<string>();
  const groups = new Map<string, ReferenceGroup>();
  for (const {
    document,
    request: { locale },
  } of sources) {
    if (!document?.references?.length) continue;
    const revision = sourceHref(exactSource(document, locale));
    if (seen.has(revision)) continue;
    seen.add(revision);
    const labels = new Map<string, string>();
    visitReferenceNodes(document.body.doc, (node) => {
      const id = componentReferenceId(node);
      if (id) labels.set(id, String(node.attrs?.fallback ?? ''));
    });
    const text = new Map(passages(document).map((p) => [p.id, p.text]));
    for (const { target, sourceBlockId, id, role } of document.references) {
      if (target && target.kind !== 'revision') continue;
      const request = target && {
        locale,
        documentId: target.documentId,
        revisionId: target.revisionId,
        citation: { sha256: target.sha256, ...(target.blockId ? { blockId: target.blockId } : {}) },
      };
      // Never merge redactions or read their fallback labels as destination metadata.
      const key = request ? sourceHref(request) : JSON.stringify([revision, id]);
      let group = groups.get(key);
      if (!group) {
        group = { key, request, occurrences: [], revisions: new Set() };
        groups.set(key, group);
      }
      group.revisions.add(revision);
      group.occurrences.push({
        title: document.title,
        origin: exactSource(document, locale, sourceBlockId),
        role,
        label: target ? (labels.get(id) ?? '') : '',
        text: sourceBlockId ? text.get(sourceBlockId) : undefined,
      });
    }
  }
  return [...groups.values()].sort((a, b) => b.revisions.size - a.revisions.size);
}
