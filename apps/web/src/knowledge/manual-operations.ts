import { useQueryClient } from '@tanstack/react-query';
import { operationIsAdmitted, useOperation } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import { browserObservation } from '../reader/lifetime/index';
import { readerSessionSource } from '../reader/lifetime';
import { getLocale } from '../paraglide/runtime.js';
import type { KnowledgePrivateOperations } from './private-page';
import type { KnowledgePrivateHead } from './private-knowledge';
import type { KnowledgeCollaboratorsRead } from './notebook-collaboration';
import type { KnowledgeRestoreOperations } from './restore-visit';
import type { KnowledgeExportResult } from './transfer';
import {
  exportKnowledgeOwnTransferRequest,
  prepareKnowledgeTransferRequest,
  previewKnowledgeRestoreRequest,
  readKnowledgeCollaborationVisit,
  readKnowledgeCollaboratorsVisit,
  restoreKnowledgeFileRequest,
} from './private-server';
import { knowledgeNavigationBinding, knowledgeOwnerExposureRevision } from './navigation-return';
import { manualSource } from './manual-file';

export type ManualOperations = {
  current: () => boolean;
  role: () => Promise<boolean | 'denied'>;
  grants: (cursor: string | null) => Promise<KnowledgeCollaboratorsRead>;
  download: () => Promise<KnowledgeExportResult>;
  restore: KnowledgeRestoreOperations;
  destinationBinding: string;
  destination: Pick<KnowledgePrivateOperations, 'read' | 'revise' | 'readOutline'>;
};

const ownerOperations = [
  'knowledge_notebook.collaboration',
  'knowledge_document.own_export',
  'knowledge_document.private_read',
] as const;
const recipientOperations = [
  'knowledge_notebook.collaboration',
  'knowledge_document.collaboration_revise',
  'knowledge_document.private_read',
  'knowledge_document.revise',
  'knowledge_notebook.outline',
  'knowledge_notebook.restore_preview',
  'knowledge_notebook.restore_from_backup',
] as const;

export function useManualOperations(
  head: KnowledgePrivateHead,
  csrfToken: string,
  role: 'owner' | 'editor',
  destination: ManualOperations['destination'],
): ManualOperations | undefined {
  const client = useQueryClient();
  const session = readerSessionSource(client);
  const sessionRevision = session.snapshot();
  const lifetime = browserObservation(client);
  const exposure = lifetime.getSnapshot();
  const locale = getLocale();
  // Subscribe to admission updates. Each callback also checks every required operation.
  const admitted = useOperation('knowledge_notebook.collaboration');
  if (!admitted || exposure.state !== 'signed-in' || exposure.observation.subject !== head.accountId) return;
  const key = viewerExposureQuery(exposure.observation).queryKey;
  const required = role === 'owner' ? ownerOperations : recipientOperations;
  const current = () => {
    const observed = lifetime.getSnapshot();
    const state = client.getQueryState(key);
    return (
      session.snapshot() === sessionRevision &&
      observed.state === 'signed-in' &&
      observed.observation.id === exposure.observation.id &&
      getLocale() === locale &&
      state?.status === 'success' &&
      state.data?.subject === head.accountId &&
      state.data.state !== 'denied' &&
      state.data.state !== 'unavailable' &&
      required.every((op) => operationIsAdmitted(op, state.data?.admitted))
    );
  };
  if (!current()) return;
  const headers = { 'X-CSRF-Token': csrfToken };
  const expected = { viewer: head.accountId, csrfToken };
  const notebookId = head.notebookId;
  return {
    current,
    destination,
    destinationBinding: knowledgeNavigationBinding(
      head.accountId,
      csrfToken,
      sessionRevision,
      knowledgeOwnerExposureRevision(exposure.observation, client.getQueryState(key)),
      locale,
    ),
    async role() {
      const result = await readKnowledgeCollaborationVisit({ data: { notebookId, expected }, headers });
      if (result.state === 'unavailable') return false;
      return result.state === 'ready' && result.role === role ? true : 'denied';
    },
    grants: (cursor) => readKnowledgeCollaboratorsVisit({ data: { notebookId, expected, cursor }, headers }),
    download: () => exportKnowledgeOwnTransferRequest({ data: { source: manualSource(head), expected }, headers }),
    restore: {
      current,
      subscribeRetirement(retire) {
        const check = () => {
          if (!current()) retire();
        };
        const stops = [session.subscribe(check), lifetime.subscribe(check), client.getQueryCache().subscribe(check)];
        return () => stops.forEach((stop) => stop());
      },
      prepare: () => prepareKnowledgeTransferRequest({ data: expected, headers }),
      preview: (bytes) =>
        previewKnowledgeRestoreRequest({ data: { address: { kind: 'notebook' }, bytes, expected }, headers }),
      restore: (intent) => restoreKnowledgeFileRequest({ data: { ...intent, ...intent.binding }, headers }),
    },
  };
}
