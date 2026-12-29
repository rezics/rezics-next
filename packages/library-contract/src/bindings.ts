import type { LibraryRef, LibraryScope } from './types.ts';

export type BindingLocation =
  | { kind: 'folder' | 'file'; path: string }
  | { kind: 'game' | 'tool' | 'minecraft'; instanceId: string }
  | { kind: 'world'; instanceId: string; world: string };

export type BindingView = {
  id: string;
  revision: number;
  ref: LibraryRef;
  location: BindingLocation;
  preferred: boolean;
  branch?: string;
  commit?: string;
  status: 'ready' | 'missing' | 'replaced' | 'changed' | 'incompatible' | 'unavailable';
};

export type BindingSelection = { ref: LibraryRef; bindingId?: string; branch?: string; commit?: string };
export type LibraryResolution =
  | { status: 'ready'; location: BindingLocation | { kind: 'url'; url: string }; binding?: BindingView }
  | {
      status:
        | 'ambiguous'
        | 'unbound'
        | 'missing'
        | 'replaced'
        | 'changed'
        | 'incompatible'
        | 'unavailable'
        | 'incomplete';
    };
export type BindingEdit =
  | { action: 'bind'; ref: LibraryRef; location: BindingLocation; preferred?: boolean }
  | { action: 'replace'; ref: LibraryRef; id: string; revision: number; location: BindingLocation }
  | { action: 'remove' | 'prefer'; ref: LibraryRef; id: string; revision: number };
export type BindingPlan = { planId: string; edits: BindingEdit[]; evidence?: BindingCandidate[]; expiresAt: number };
export type BindingOutcome = { status: 'saved' | 'removed' | 'stale' | 'failed'; id?: string };
export type BindingCandidate = { location: BindingLocation; evidence: string; branch?: string; commit?: string };
export type BindingPage<T> = { items: T[]; next: string | null; incomplete?: boolean };

export type BindingService = {
  list(ref: LibraryRef, cursor?: string): Promise<BindingPage<BindingView>>;
  identify(scope: LibraryScope, location: BindingLocation, cursor?: string): Promise<BindingPage<LibraryRef>>;
  discover(ref: LibraryRef, root: string, cursor?: string): Promise<BindingPage<BindingCandidate>>;
  plan(edits: BindingEdit[]): Promise<BindingPlan>;
  /** The host may withdraw an offer during the final asynchronous authority checks. */
  apply(planId: string, beforeCommit?: () => void): Promise<BindingOutcome[]>;
  resolve(selection: BindingSelection): Promise<LibraryResolution>;
  close(): void;
};
