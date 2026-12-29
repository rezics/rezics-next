/** The host supplies the account separately. Local identifiers are scoped to its OS profile. */
export type LibraryScope = 'local' | 'personal' | `organization:${string}`;
export type LibraryResourceKind = 'project' | 'repository' | 'game' | 'software' | 'asset' | 'book' | 'other';
export type LibraryTargetKind =
  | 'folder'
  | 'file'
  | 'repository'
  | 'game'
  | 'tool'
  | 'minecraft'
  | 'world'
  | 'link'
  | 'roblox';

export type LibraryTarget = {
  id: string;
  name: string;
  kind: LibraryTargetKind;
  /** Same-scope repository resource supplying this projected component. */
  repositoryId?: string;
  relativePath?: string;
  /** A public HTTPS page, never a launch command. */
  url?: string;
};

export type LibraryDraft = {
  kind: LibraryResourceKind;
  name: string;
  description?: string;
  tags?: string[];
  subjectId?: string;
  targets: LibraryTarget[];
};

export type LibraryResource = LibraryDraft & { id: string; revision: number };
export type LibraryRef = { scope: LibraryScope; resourceId: string; targetId?: string; revision?: number };
export type LibraryQuery = {
  scope: LibraryScope;
  query?: string;
  kind?: LibraryResourceKind;
  /** Resources with at least one component supplied by this same-scope repository. */
  repositoryId?: string;
  cursor?: string;
  limit?: number;
};
export type LibraryPage = { items: LibraryResource[]; next: string | null };
export type LibraryWrite = {
  scope: LibraryScope;
  id: string;
  expectedRevision: number;
  commandId: string;
  draft: LibraryDraft | null;
};
export type LibraryReceipt = { id: string; revision: number };
export type LibraryReader = {
  find(query: LibraryQuery): Promise<LibraryPage>;
  get(scope: LibraryScope, id: string): Promise<LibraryResource | null>;
  save(change: LibraryWrite): Promise<LibraryReceipt>;
};
