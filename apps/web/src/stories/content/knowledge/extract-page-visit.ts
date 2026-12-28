import { writeReference } from '../../../knowledge/reference-model';
import { fromPlainText, normalizeDocument, withDocumentIds, type DocumentNode } from '@rezics/document';
import { admitKnowledgeOutline } from '../../../knowledge/navigation';
import { savedLinkExample } from './saved-link-example';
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
    notebookTitle: scenario.startsWith('extract-briefing') ? 'Book club' : 'River crossings',
    notebookSubjectId: journal.subjectIds[0]!,
  };
  if (scenario === 'extract-anchor') {
    const reference = writeReference(
      { body: journal.body, references: [] },
      {
        id: 'sailing',
        role: 'about',
        sourceBlockId: journal.body.doc.content![6]!.attrs!.id as string,
        target: { kind: 'subject', subjectId: journal.subjectIds[0]! },
      },
      'Sailing',
    );
    journal = { ...journal, ...reference };
  }
  const pages = new Map<string, KnowledgePrivateHead>([
    [journal.documentId, { ...journal, placement, sha256: 'a'.repeat(64) }],
  ]);
  const receipts = new Map<string, { intent: string; receipt: KnowledgeDocumentReceipt }>();
  let reads = 0;
  let parentReads = 0;
  let childReads = 0;
  let saved: { intent: string; receipt: { documentId: string; revisionId: string } } | undefined;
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
      // Only one revision per document is available in this example.
      compare: async () => ({ state: 'not-found', status: 404 }),
    },
    backlinks: {
      readNotebooks: async () => ({ state: 'ready', page: { kind: 'owned', notebooks: [], next: null } }),
      async read(address, request) {
        const head = pages.get(address.documentId);
        if (!head) return { state: 'not-found', status: 404 };
        return savedLinkExample(head, request, [...pages.values()]);
      },
    },
    async read(address) {
      const head = pages.get(address.documentId);
      if (!head || address.notebookId !== head.notebookId) return { state: 'not-found', status: 404 };
      if (pages.size > 1) {
        const parent = address.documentId === journal.documentId;
        const visit = parent ? ++parentReads : ++childReads;
        if (!parent && visit >= 2 && scenario === 'extract-child-away') return { state: 'not-found', status: 404 };
        if (
          (visit === 2 && scenario === (parent ? 'extract-parent-edited' : 'extract-child-edited')) ||
          (!parent && visit === 3 && scenario === 'extract-child-late') ||
          (!parent && visit === 4 && scenario === 'extract-retry-edited')
        ) {
          const changed = {
            ...head,
            revisionId: pageId(),
            sha256: 'e'.repeat(64),
            ...(parent ? { title: 'Revised river survey' } : { body: fromPlainText('First sailing now at eight.', 'blocks') }),
          };
          pages.set(address.documentId, changed);
          return { state: 'ready', ...identity, head: changed };
        }
      }
      if (scenario.endsWith('-changed') && ++reads === 3) {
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
        references: command.references,
        sha256: 'c'.repeat(64),
        placement: { ...placement, placementId: receipt.placementId, structureRevisionId: receipt.structureRevisionId },
      });
      receipts.set(command.idempotencyKey, { intent: JSON.stringify(command), receipt });
      return scenario === 'extract-retry' ? { state: 'uncertain' } : { state: 'acknowledged', receipt };
    },
    async revise(command) {
      if (scenario === 'extract-retry-edited') return { state: 'uncertain' };
      if (scenario === 'extract-save-race') return { state: 'conflict', status: 412 };
      if (saved && saved.intent === JSON.stringify(command)) return { state: 'acknowledged', receipt: saved.receipt };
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
      const receipt = { documentId: command.documentId, revisionId };
      if (scenario === 'extract-parent-lost' && !saved) {
        saved = { intent: JSON.stringify(command), receipt };
        return { state: 'uncertain' };
      }
      return { state: 'acknowledged', receipt };
    },
  };
}

export function weeklyBriefing(head: KnowledgePrivateHead): KnowledgePrivateHead {
  const paragraph = (text: string): DocumentNode => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const heading = (level: number, text: string): DocumentNode => ({
    ...paragraph(text),
    type: 'heading',
    attrs: { level },
  });
  const task = (checked: boolean, label: string, ...children: DocumentNode[]): DocumentNode => ({
    type: 'taskItem',
    attrs: { checked },
    content: [paragraph(label), ...children],
  });
  return {
    ...head,
    title: 'Week four',
    body: normalizeDocument({
      version: 'rezics-document-v1',
      profile: 'blocks',
      doc: withDocumentIds({
        type: 'doc',
        content: [
          heading(1, 'Reading group'),
          paragraph('The ending divided the room.'),
          heading(2, 'Discussion'),
          paragraph('A participant wants to leave early.'),
          {
            type: 'taskList',
            content: [
              task(true, 'Choose a passage: chapter six', paragraph('The old lighthouse scene.'), {
                type: 'taskList',
                content: [task(true, 'Who will read? Sam volunteered.')],
              }),
              task(false, 'Prepare a question'),
            ],
          },
          heading(3, 'Follow-up'),
          paragraph('Send the recording to Sam.'),
          heading(2, 'Attendance'),
          paragraph('Three late arrivals.'),
          heading(1, 'Private notes'),
          { type: 'paragraph', content: [{ type: 'text', text: 'The final twist', marks: [{ type: 'spoiler' }] }] },
        ],
      }),
    }),
  };
}
