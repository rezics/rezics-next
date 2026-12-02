import type { ClientKernel } from './kernel/http/kernel.ts';

type Routes = ClientKernel['~Routes']['v1'];
type Notebook = Routes['accounts'][':accountId']['knowledge']['notebooks'][':notebookId'];
type Document = Notebook['documents'][':documentId'];
type Revise = Routes['knowledge']['documents'][':id']['revisions']['$revise']['post'];
type Page = NonNullable<Notebook['outline']['get']['query']>;
type NotebookParams = { notebookId: string };
type DocumentParams = NotebookParams & { documentId: string };
type OwnerParams = NotebookParams & { accountId: string };
type MemberParams = OwnerParams & { collaboratorId: string };
type RealmParams = OwnerParams & { realmId: string };
type Role = 'reader' | 'editor';

type WithParams<Method, Params> = Omit<Method, 'params'> & { params: Params };
type WithResult<Method extends { response: { 200: unknown } }, Result> = Omit<Method, 'response'> & {
  response: Omit<Method['response'], 200> & { 200: Result };
};
type Metadata = WithResult<
  WithParams<Notebook['get'], NotebookParams>,
  Notebook['get']['response'][200] & {
    role: 'owner' | Role;
  }
>;
type Outline = Omit<WithParams<Notebook['outline']['get'], NotebookParams>, 'query'> & {
  query: Pick<Page, 'limit' | 'cursor' | 'parentPlacementId'>;
};
type CurrentDraft = Omit<WithParams<Document['get'], DocumentParams>, 'query'> & { query: unknown };
type RoleList = Omit<
  WithResult<
    Notebook['get'],
    {
      collaborators: { accountId: string; role: Role }[];
      realms: { realmId: string; role: Role }[];
      next: string | null;
    }
  >,
  'query'
> & { query: Pick<Page, 'limit' | 'cursor'> };
type RoleWrite<Params, Key extends string, Body> = Omit<
  WithResult<WithParams<Revise, Params>, Record<Key, string> & { role: Role | null }>,
  'body'
> & { body: Body };

type NotebookCollaboration = {
  get: Metadata;
  outline: { get: Outline };
  documents: {
    ':documentId': {
      get: CurrentDraft;
      patch: WithParams<Revise, DocumentParams>;
      compare: { get: WithParams<Document['compare']['get'], DocumentParams> };
    };
  };
};
type NotebookCollaborators = {
  get: RoleList;
  ':collaboratorId': {
    put: RoleWrite<MemberParams, 'accountId', { role: Role }>;
    delete: RoleWrite<MemberParams, 'accountId', unknown>;
  };
  realms: {
    ':realmId': {
      put: RoleWrite<RealmParams, 'realmId', { role: Role }>;
      delete: RoleWrite<RealmParams, 'realmId', unknown>;
    };
  };
};

/** Derive the additional paths from existing Knowledge wire methods until ordinary Kernel emission publishes them. */
export type KnowledgeCollaborationRoutes = Routes['knowledge'] extends {
  notebooks: { ':notebookId': { collaboration: unknown } };
}
  ? Routes['knowledge']
  : Routes['knowledge'] & { notebooks: { ':notebookId': { collaboration: NotebookCollaboration } } };

export type KnowledgeCollaboratorRoutes = Notebook extends { collaborators: unknown }
  ? Routes['accounts']
  : Routes['accounts'] & {
      ':accountId': { knowledge: { notebooks: { ':notebookId': { collaborators: NotebookCollaborators } } } };
    };
