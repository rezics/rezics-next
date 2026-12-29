import type {
  LibraryPage,
  LibraryQuery,
  LibraryReceipt,
  LibraryResource,
  LibraryScope,
  LibraryTeam as Team,
  LibraryTeams as Teams,
  LibraryWrite,
} from '@rezics/library-contract';

export type { Team };

export type Request =
  | { op: 'find'; query: LibraryQuery }
  | { op: 'get'; scope: LibraryScope; id: string }
  | { op: 'save'; change: LibraryWrite }
  | { op: 'teams'; cursor?: string }
  | { op: 'team'; id: string };

export type Reply =
  | { op: 'find'; value: LibraryPage }
  | { op: 'get'; value: LibraryResource | null }
  | { op: 'save'; value: LibraryReceipt }
  | { op: 'teams'; value: Teams }
  | { op: 'team'; value: Team }
  | { op: 'failed'; status: number };

export type Access = {
  current: () => boolean;
  writable: boolean;
  send: (request: Request, signal: AbortSignal) => Promise<Reply>;
};
