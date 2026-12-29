import type { LibraryReader } from './types.ts';
import type { BindingLocation, BindingPage, BindingSelection, BindingService } from './bindings.ts';

export type LibraryChoice = { location: BindingLocation; name: string; detail?: string };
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
  Omit<BindingService, 'close'> & {
    pick(kind: 'file' | 'folder'): Promise<BindingLocation | null>;
    choices(query: LibraryChoiceQuery): Promise<BindingPage<LibraryChoice>>;
    open(selection: BindingSelection): Promise<LibraryOpen>;
  };
