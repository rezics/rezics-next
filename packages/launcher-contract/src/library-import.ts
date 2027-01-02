export type LibraryImportSource = 'folder' | 'steam';

export type LibraryImportCandidate = {
  id: number;
  executable: string;
  duplicate?: { name: string; archived: true } | { name: string; archived: false; instanceId: string };
};

export type LibraryImportGame = {
  directory: string;
  name: string;
  steamAppId?: string;
  otherSteamCopy?: string;
  candidates: LibraryImportCandidate[];
};

export type LibraryImportPreview = {
  token: string;
  nextBatch?: true;
  root: string;
  source: LibraryImportSource;
  games: LibraryImportGame[];
  warnings: string[];
};

export type LibraryImportSelection = { id: number; name: string };
export type LibraryImportResult =
  | { id: number; status: 'imported' | 'existing'; name: string; instanceId: string }
  | { id: number; status: 'archived'; name: string }
  | { id: number; status: 'error'; message: string };

export type SteamCoverPreview = {
  covers: { id: number; mime: 'image/jpeg' | 'image/png'; base64: string }[];
  limited: boolean;
};

export type LibraryImportDesktopApi = {
  scanSteamCovers(token: string, ids: number[]): Promise<SteamCoverPreview | null>;
  scanGameFolder(source: LibraryImportSource, request: string): Promise<LibraryImportPreview | null>;
  continueGameFolderScan(token: string, request: string): Promise<LibraryImportPreview | null>;
  cancelGameFolderScan(request: string): Promise<void>;
  importScannedGames(token: string, selections: LibraryImportSelection[]): Promise<LibraryImportResult[]>;
};
