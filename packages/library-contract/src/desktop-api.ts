import type { LibraryReader, LibraryRef } from './types.ts';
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

export type LibraryDesktopApi = LibraryReader &
  Omit<BindingService, 'close' | 'apply'> & {
    apply(planId: string): Promise<BindingOutcome[]>;
    teams(cursor?: string): Promise<LibraryTeams>;
    page(ref: LibraryRef, source: LibrarySourcePage): Promise<LibraryOpen>;
    pick(kind: 'file' | 'folder'): Promise<BindingLocation | null>;
    choices(query: LibraryChoiceQuery): Promise<BindingPage<LibraryChoice>>;
    open(selection: BindingSelection): Promise<LibraryOpen>;
  };
