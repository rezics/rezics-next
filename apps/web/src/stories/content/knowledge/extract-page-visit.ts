import { admitKnowledgeOutline } from '../../../knowledge/navigation';
import { liveUsesExample } from './live-uses-example';
import type { KnowledgePrivateOperations } from '../../../knowledge/private-page';
import type { KnowledgePrivateHead, KnowledgeDocumentReceipt } from '../../../knowledge/private-knowledge';

// Managed authoring addresses use routed IDs, including when a new page has no images yet.
function pageId() {
  const id = crypto.randomUUID();
  return id.slice(0, 14) + '7' + id.slice(15);
}

export function extractionVisit(
  operations: KnowledgePrivateOperations,
  journal: KnowledgePrivateHead,
  scenario: string,
  identity: { viewer: string; csrfToken: string; credential: string },
): KnowledgePrivateOperations {
  const placement = {
    placementId: pageId(),
    structureRevisionId: pageId(),
    notebookTitle: 'River crossings',
    notebookSubjectId: journal.subjectIds[0]!,
  };
  const pages = new Map<string, KnowledgePrivateHead>([
    [journal.documentId, { ...journal, placement, sha256: 'a'.repeat(64) }],
  ]);
  const receipts = new Map<string, { intent: string; receipt: KnowledgeDocumentReceipt }>();
  let reads = 0;
  return {
    ...operations,
    async readOutline(request) {
      if (request.notebookId !== journal.notebookId) return { state: 'not-found', status: 404 };
      const parent = pages.get(journal.documentId)!;
      const children = [...pages.values()].filter((item) => item.documentId !== parent.documentId);
      const { parentPlacementId } = request;
      const branch =
        parentPlacementId === null ? [parent] : parentPlacementId === placement.placementId ? children : [];
      return admitKnowledgeOutline(
        200,
        {
          notebookId: journal.notebookId,
          structureRevisionId: parent.placement!.structureRevisionId,
          parentPlacementId,
          placements: branch.map((item, index) => ({
            documentId: item.documentId,
            placementId: item.placement!.placementId,
            parentPlacementId,
            title: item.title,
            position: String(index + 1),
          })),
          next: null,
        },
        request,
      );
    },
    history: {
      async read(address) {
        const head = pages.get(address.documentId);
        if (!head?.sha256) return { state: 'not-found', status: 404 };
        const { documentId, revisionId, title, language, licence, sha256 } = head;
        return {
          state: 'ready',
          page: {
            documentId,
            next: null,
            revisions: [
              {
                revisionId,
                title,
                language,
                licence,
                sha256,
                savedBy: 'owner',
                createdAt: '2026-11-03T09:00:00Z',
              },
            ],
          },
        };
      },
      compare: async () => ({ state: 'unavailable' }),
    },
    backlinks: {
      readNotebooks: async () => ({ state: 'ready', page: { kind: 'owned', notebooks: [], next: null } }),
      async read(address, request) {
        const head = pages.get(address.documentId);
        if (!head) return { state: 'not-found', status: 404 };
        return request.scope === 'live'
          ? liveUsesExample(head, request, [...pages.values()])
          : { state: 'ready', page: { items: [], next: null } };
      },
    },
    async read(address) {
      const head = pages.get(address.documentId);
      if (!head || address.notebookId !== head.notebookId) return { state: 'not-found', status: 404 };
      if (scenario === 'extract-changed' && ++reads === 3) {
        const changed = {
          ...head,
          title: 'Revised river survey',
          revisionId: pageId(),
          sha256: 'b'.repeat(64),
        };
        pages.set(address.documentId, changed);
        return { state: 'ready', ...identity, head: changed };
      }
      return { state: 'ready', ...identity, head };
    },
    async inspectReference({ target, notebookId }) {
      const head = target.kind === 'document' ? pages.get(target.documentId) : null;
      if (!head?.sha256 || head.notebookId !== notebookId) return { state: 'not-found' };
      const { documentId, revisionId, sha256, title, body } = head;
      return {
        state: 'ready',
        documentId,
        revisionId,
        sha256,
        title,
        body,
        mediaSelection: { representation: 'authoring', documentId, revisionId, sourceSha256: sha256 },
      };
    },
    async createDocument(command) {
      const replay = receipts.get(command.idempotencyKey);
      if (replay)
        return replay.intent === JSON.stringify(command)
          ? { state: 'acknowledged', receipt: replay.receipt }
          : { state: 'conflict', status: 412 };
      if (
        !command.requireUnshared ||
        command.binding.viewer !== identity.viewer ||
        command.notebookId !== journal.notebookId ||
        command.references.length ||
        command.parentPlacementId !== placement.placementId ||
        command.subjectId !== placement.notebookSubjectId
      )
        return { state: 'invalid', status: 422 };
      if (scenario === 'extract-shared') return { state: 'conflict', status: 412, reason: 'notebook_shared' };
      const parent = pages.get(journal.documentId)!;
      if (command.structureRevisionId !== parent.placement!.structureRevisionId)
        return { state: 'conflict', status: 412 };
      const receipt = {
        notebookId: journal.notebookId,
        documentId: pageId(),
        revisionId: pageId(),
        structureRevisionId: pageId(),
        placementId: pageId(),
      };
      pages.set(journal.documentId, {
        ...parent,
        placement: { ...placement, structureRevisionId: receipt.structureRevisionId },
      });
      pages.set(receipt.documentId, {
        ...journal,
        documentId: receipt.documentId,
        revisionId: receipt.revisionId,
        title: command.title,
        body: command.body,
        sha256: 'c'.repeat(64),
        placement: { ...placement, placementId: receipt.placementId, structureRevisionId: receipt.structureRevisionId },
      });
      receipts.set(command.idempotencyKey, { intent: JSON.stringify(command), receipt });
      return scenario === 'extract-retry' ? { state: 'uncertain' } : { state: 'acknowledged', receipt };
    },
    async revise(command) {
      const head = pages.get(command.documentId);
      if (!head || command.expectedHeadRevisionId !== head.revisionId) return { state: 'conflict', status: 412 };
      const revisionId = pageId();
      pages.set(command.documentId, {
        ...head,
        revisionId,
        sha256: 'd'.repeat(64),
        title: command.title,
        body: command.body,
        references: command.references,
      });
      return { state: 'acknowledged', receipt: { documentId: command.documentId, revisionId } };
    },
  };
}
