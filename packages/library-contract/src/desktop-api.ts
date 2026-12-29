import { isLibraryQuery, isLibraryRef } from './portable.ts';
import type { LibraryQuery, LibraryReader, LibraryRef, LibraryResource } from './types.ts';
import type { BindingLocation, BindingOutcome, BindingPage, BindingSelection, BindingService } from './bindings.ts';

export type LibraryChoice = { location: BindingLocation; name: string; detail?: string };
export type LibraryTeam = { id: string; displayName: string | null; handle: string | null; owner: boolean };
export type LibraryTeams = { items: LibraryTeam[]; next: string | null };
export type LibrarySourcePage = 'catalogue' | 'repository';
export type LibraryChoiceQuery = {
  kind: 'game' | 'tool' | 'minecraft' | 'world';
  instanceId?: string;
  query?: string;
  cursor?: string;
};

export type LibraryOpen =
  | { status: 'opened' }
  | { status: 'inspect'; location: BindingLocation }
  | { status: 'changed' | 'unavailable' | 'cancelled' };

export const libraryShelfPageSize = 12;

/** A saved association for display. The host verifies the pinned selection again on open. */
export type LibraryPreview =
  | { status: 'linked'; bindingId: string; location: BindingLocation }
  /** Direct associations only. No execution destination or inherited availability is implied. */
  | { status: 'targets'; linked: string[] }
  | { status: 'ambiguous' | 'unbound' | 'review' };

export type LibraryShelfQuery = LibraryQuery | Pick<LibraryRef, 'scope' | 'resourceId'>;
export function isLibraryShelfQuery(value: unknown): value is LibraryShelfQuery {
  return isLibraryQuery(value) || (isLibraryRef(value) && !('revision' in value) && !('targetId' in value));
}

export type LibraryShelfPage = {
  items: Array<{ item: LibraryResource; preview?: LibraryPreview }>;
  next: string | null;
};

export type LibraryDesktopApi = LibraryReader &
  Omit<BindingService, 'close' | 'apply'> & {
    apply(planId: string): Promise<BindingOutcome[]>;
    shelf(query: LibraryShelfQuery): Promise<LibraryShelfPage>;
    teams(cursor?: string): Promise<LibraryTeams>;
    page(ref: LibraryRef, source: LibrarySourcePage): Promise<LibraryOpen>;
    pick(kind: 'file' | 'folder'): Promise<BindingLocation | null>;
    choices(query: LibraryChoiceQuery): Promise<BindingPage<LibraryChoice>>;
    open(selection: BindingSelection): Promise<LibraryOpen>;
  };
