import type { ClientKernel } from './kernel/http/kernel.ts';
import type { KnowledgeExport } from './kernel/content/knowledge-portable.ts';

type Routes = ClientKernel['~Routes']['v1'];
type Copy = Routes['knowledge']['notebooks'][':id']['documents']['$copy']['post'];
type OwnedNotebook = Routes['accounts'][':accountId']['knowledge']['notebooks'][':notebookId']['get'];
type Receipt = Copy['response'][201];
type DocumentParams = { id: string };

type PortabilityPost<Params, Body, Status extends 200 | 201, Value> = {
  post: Omit<Copy, 'body' | 'params' | 'response'> & {
    body: Body;
    params: Params;
    response: Omit<Copy['response'], 201> & Record<Status, Value>;
  };
};

type DocumentFile = { document: unknown };
type NotebookFile = { backup: unknown };
type Reviewed = { sha256: string; title: string };
type DocumentPreview = Reviewed & {
  language: string | null;
  licence: string;
  snapshot: unknown;
  referenceCount: number;
  structureRevisionId: string;
};
type NotebookPreview = Reviewed & { subjectId: string; documentCount: number };
type BackupFile = Omit<NotebookPreview, 'documentCount'> & {
  version: 'knowledge-notebook-backup-v1';
  documents: { placementId: string; parentPlacementId: string | null; document: KnowledgeExport }[];
};

type RestorePaths = {
  notebooks: {
    ':id': {
      documents: {
        $restorePreview: PortabilityPost<DocumentParams, DocumentFile, 200, DocumentPreview>;
        $restoreFromExport: PortabilityPost<
          DocumentParams,
          DocumentFile & { sha256: string; expectedStructureRevisionId: string; parentPlacementId: string | null },
          201,
          Pick<Receipt, 'notebookId' | 'structureRevisionId'> & {
            documentId: string;
            placementId: string;
            revisionId: string;
          }
        >;
      };
    };
    $restorePreview: PortabilityPost<{}, NotebookFile, 200, NotebookPreview>;
    $restoreFromBackup: PortabilityPost<
      {},
      NotebookFile & { sha256: string },
      201,
      Pick<Receipt, 'notebookId' | 'structureRevisionId'> & { documentCount: number }
    >;
  };
};

type BackupGet = Omit<OwnedNotebook, 'query' | 'response'> & {
  query: unknown;
  response: Omit<OwnedNotebook['response'], 200> & { 200: BackupFile };
};

/** Keep the mounted Eden methods usable while the full declaration publication catches up. */
export type KnowledgePortabilityRoutes<Mounted> = Mounted extends {
  notebooks: {
    ':id': { documents: { $restorePreview: unknown; $restoreFromExport: unknown } };
    $restorePreview: unknown;
    $restoreFromBackup: unknown;
  };
}
  ? Mounted
  : Mounted & RestorePaths;
export type KnowledgePortabilityAccounts<Mounted> = Mounted extends {
  ':accountId': { knowledge: { notebooks: { ':notebookId': { backup: unknown } } } };
}
  ? Mounted
  : Mounted & { ':accountId': { knowledge: { notebooks: { ':notebookId': { backup: { get: BackupGet } } } } } };
