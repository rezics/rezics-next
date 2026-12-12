import type { ApplicationDataValues } from '@rezics/client';

export type LibrarySource = ApplicationDataValues['sources']['sources'][number];
export type SourceProblem = 'missing' | 'denied' | 'revoked' | 'preparing' | 'stale' | 'unavailable';

export type SourceChoice = {
  source: LibrarySource;
  title: string;
  membership?: 'curated' | 'dynamic';
  problem?: SourceProblem;
};

export const typedShelves: SourceChoice[] = [
  { source: { kind: 'shelf', id: 'video-games' }, title: 'Video games' },
  { source: { kind: 'shelf', id: 'visual-novels' }, title: 'Visual novels' },
];

export type SourceReview = {
  handle: string;
  selected: SourceChoice[];
  saved: { revision: number; writable: boolean; ids: string[] } | null;
};

export type SourceDirectory =
  | { status: 'ready'; choices: SourceChoice[]; next: string | null }
  | { status: SourceProblem };

export type SourcePage = {
  choice: SourceChoice;
  entries: { subjectId: string; title: string | null }[];
  metadataUnavailable: boolean;
  next: string | null;
};

export interface CloudApi {
  openLibrarySources(accountId: string, saved: boolean, request: string): Promise<SourceReview>;
  listLibraryCollections(handle: string, continuation?: string): Promise<SourceDirectory>;
  selectLibrarySources(handle: string, ids: string[]): Promise<SourceReview>;
  readLibrarySource(handle: string, id: string, continuation?: string): Promise<SourcePage>;
  saveLibrarySources(handle: string): Promise<'saved' | 'queued'>;
  closeLibrarySources(request: string): Promise<void>;
}

export const cloudCommands = [
  'openLibrarySources',
  'listLibraryCollections',
  'selectLibrarySources',
  'readLibrarySource',
  'saveLibrarySources',
  'closeLibrarySources',
] as const satisfies readonly (keyof CloudApi)[];
