import { knowledgeAuthoringBlankDraft } from './authoring';
import { folderDraft, type FolderStep } from './folder-plan';
import type { KnowledgeDocumentCommand, KnowledgeDocumentReceipt } from './private-knowledge';
import {
  createKnowledgePrivateDocumentRequest,
  prepareKnowledgeTransferRequest,
  readKnowledgeNavigationVisit,
  readKnowledgeNotebookMetadataVisit,
} from './private-server';

type Owner = { viewer: string; csrfToken: string };
export type FolderDestination = { notebookId: string; title: string; subjectId: string; structureRevisionId: string };

export async function folderDestination(notebookId: string, expected: Owner, signal?: AbortSignal) {
  const headers = { 'X-CSRF-Token': expected.csrfToken };
  const [info, outline] = await Promise.all([
    readKnowledgeNotebookMetadataVisit({ data: { notebookId, expected }, headers, ...(signal && { signal }) }),
    readKnowledgeNavigationVisit({
      data: {
        request: { kind: 'outline', notebookId, parentPlacementId: null },
        expected,
      },
      headers,
      ...(signal && { signal }),
    }),
  ]);
  if (
    info.state !== 'ready' ||
    outline.state !== 'ready' ||
    outline.page.kind !== 'outline' ||
    outline.page.notebookId !== notebookId ||
    info.metadata.notebookId !== notebookId
  )
    return null;
  return { ...info.metadata, structureRevisionId: outline.page.structureRevisionId };
}

type Intent = Omit<KnowledgeDocumentCommand, 'authorization'> & Owner & { credential: string };
export type ImportStatus = 'writing' | 'paused' | 'retry' | 'changed' | 'shared' | 'stopped' | 'done';

// This lives only in the mounted owner visit. Closing pauses between writes. An ambiguous reply
// keeps exactly the original command, including the generated component IDs and bound credential.
export class FolderTransfer {
  readonly saved = new Map<string, KnowledgeDocumentReceipt>();
  private intent?: Intent | undefined;
  private running = false;
  private paused = false;
  private structureRevisionId: string;
  constructor(
    readonly destination: FolderDestination,
    readonly steps: FolderStep[],
    private owner: Owner,
    private destinations = new Map<string, KnowledgeDocumentReceipt>(),
  ) {
    this.destinations = new Map(destinations);
    this.structureRevisionId = destination.structureRevisionId;
  }
  pause() {
    this.paused = true;
  }

  async run(current: () => boolean, update: (status: ImportStatus) => void) {
    if (!current() || this.running) return;
    this.running = true;
    this.paused = false;
    const headers = { 'X-CSRF-Token': this.owner.csrfToken };
    try {
      while (this.saved.size < this.steps.length && current()) {
        if (this.paused) return update('paused');
        update('writing');
        if (!this.intent) {
          const prepared = await prepareKnowledgeTransferRequest({ data: this.owner, headers });
          if (!current()) return;
          if (this.paused) return update('paused');
          if (prepared.state === 'unavailable') return update('retry');
          if (
            prepared.state !== 'ready' ||
            prepared.viewer !== this.owner.viewer ||
            prepared.csrfToken !== this.owner.csrfToken
          )
            return update('stopped');
          const step = this.steps[this.saved.size]!;
          this.intent = {
            ...this.owner,
            credential: prepared.credential,
            idempotencyKey: crypto.randomUUID(),
            ...knowledgeAuthoringBlankDraft(step.title, null),
            ...folderDraft(step, this.destinations),
            notebookId: this.destination.notebookId,
            subjectId: this.destination.subjectId,
            structureRevisionId: this.structureRevisionId,
            requireUnshared: true,
            parentPlacementId: step.parent ? this.destinations.get(step.parent)!.placementId : null,
          };
        }
        const result = await createKnowledgePrivateDocumentRequest({ data: this.intent, headers });
        if (!current()) return;
        if (result.state === 'uncertain' || result.state === 'unavailable') return update('retry');
        if (result.state === 'conflict') return update(result.reason === 'notebook_shared' ? 'shared' : 'changed');
        if (result.state !== 'acknowledged') return update('stopped');
        const { receipt } = result;
        if (
          receipt.notebookId !== this.intent.notebookId ||
          receipt.structureRevisionId === this.structureRevisionId ||
          [...this.destinations.values()].some(
            (row) => row.documentId === receipt.documentId || row.placementId === receipt.placementId,
          )
        )
          return update('retry');
        this.destinations.set(this.steps[this.saved.size]!.path, receipt);
        this.saved.set(this.steps[this.saved.size]!.path, receipt);
        this.structureRevisionId = receipt.structureRevisionId;
        this.intent = undefined;
      }
      if (current()) update('done');
    } catch {
      if (current()) update('retry');
    } finally {
      this.running = false;
    }
  }
}
