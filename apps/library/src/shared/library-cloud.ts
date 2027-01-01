import type { AssetShelfType } from '@rezics/client/distribution';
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

export type PlatformChoice = { id: string; title: string; type?: string; cue?: string; description?: string };
export type CataloguePage = { matches: PlatformChoice[]; next: string | null };
export type SourceResults = {
  entries: { subjectId: string; title: string | null; type?: string; cue?: string }[];
  metadataUnavailable: boolean;
  next: string | null;
};

export type SourcePage = SourceResults & { choice: SourceChoice };
export type OwnedPage = { status: 'ready'; page: SourceResults } | { status: SourceProblem };

export const assetKinds = {
  'rezics:CreativeAsset': 'Asset',
  'rezics:AssetVersion': 'Asset version',
  'rezics:Package': 'Package',
  'rezics:PackageRelease': 'Package release',
} as const satisfies Record<AssetShelfType, string>;
export type AssetEntry = {
  subjectId: string;
  type: keyof typeof assetKinds;
  title: string | null;
  description?: string;
};
export type AssetPage = { status: 'ready'; entries: AssetEntry[]; next: string | null } | { status: SourceProblem };
export type AssetFileReview = {
  ticket: string;
  subjectId: string;
  name: string;
  size: number;
  sha256: string;
  format: string;
  measured: boolean;
  evidence: 'matched' | 'unverified';
};

export interface CloudApi {
  readLibraryAssets(handle: string, continuation?: string): Promise<AssetPage>;
  openLibraryAsset(handle: string, subjectId: string): Promise<void>;
  reviewLibraryAsset(handle: string, subjectId: string): Promise<AssetFileReview | null>;
  discardAssetReview(handle: string, ticket: string): Promise<void>;
  addAssetToProject(handle: string, ticket: string): Promise<string | null>;
  searchLibraryPlatforms(handle: string, text: string, cursor?: string): Promise<CataloguePage>;
  readOwnedGames(handle: string, platformId: string, continuation?: string): Promise<OwnedPage>;
  openLibrarySources(accountId: string, saved: boolean, request: string): Promise<SourceReview>;
  listLibraryCollections(handle: string, continuation?: string): Promise<SourceDirectory>;
  selectLibrarySources(handle: string, ids: string[]): Promise<SourceReview>;
  readLibrarySource(handle: string, id: string, continuation?: string): Promise<SourcePage>;
  saveLibrarySources(handle: string): Promise<SourceReview | 'queued'>;
  closeLibrarySources(request: string): Promise<void>;
}

export const cloudCommands = [
  'openLibrarySources',
  'readLibraryAssets',
  'openLibraryAsset',
  'reviewLibraryAsset',
  'discardAssetReview',
  'addAssetToProject',
  'searchLibraryPlatforms',
  'readOwnedGames',
  'listLibraryCollections',
  'selectLibrarySources',
  'readLibrarySource',
  'saveLibrarySources',
  'closeLibrarySources',
] as const satisfies readonly (keyof CloudApi)[];
