import { useLocaleDeparture } from '../router-departure';
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useBlocker, type ShouldBlockFn } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountConfirmationDialog } from '../accounts/confirmation-dialog';
import { m } from '../paraglide/messages.js';
import type { PreferenceChange, ReadingPreferences } from './preferences';
import { sameReading, type ReadingValues } from './reading-preferences';
import { SettingsSessionContext, useSettingsCurrent, useSettingsSessionOwner } from './settings-session-owner';

export type DraftKind =
  | 'publishing'
  | 'watches'
  | 'reading'
  | 'profile'
  | 'public-activity'
  | 'notifications'
  | 'collection-privacy'
  | 'record-defaults'
  | 'verification'
  | 'shelf';
type Draft = { kind: DraftKind; needsDecision: () => boolean };

export function readingNeedsNavigationDecision(state: {
  known: ReadingPreferences;
  draft: ReadingValues;
  pending: Readonly<PreferenceChange> | null;
}) {
  return state.pending !== null || !sameReading(state.known, state.draft);
}

/** Only mounted settings editors register here. No draft or command is copied into the navigation owner. */
export class SettingsNavigationDrafts {
  private drafts = new Set<Draft>();
  private listeners = new Set<() => void>();
  private revision = 0;
  private resolve: ((stay: boolean) => void) | null = null;
  private departureCommit: (() => void) | null = null;
  private active = true;
  private signingOut = false;
  snapshot = () => this.revision;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  kinds = () =>
    this.active
      ? new Set([...this.drafts].filter((draft) => draft.needsDecision()).map((draft) => draft.kind))
      : new Set<DraftKind>();
  needsDecision = () => this.kinds().size > 0;
  // Allow only the native sign-out departure. Keep all draft decisions live if the page stays open.
  beginSignOut = () => {
    this.signingOut = true;
  };
  cancelSignOut = () => {
    this.signingOut = false;
  };
  warnOnUnload = () => {
    if (!this.signingOut) return this.needsDecision();
    this.cancelSignOut();
    return false;
  };
  get blocked() {
    return this.resolve !== null;
  }
  refresh = () => {
    if (this.blocked && !this.needsDecision()) this.leave();
    else {
      this.revision++;
      this.listeners.forEach((listener) => listener());
    }
  };
  register = (draft: Draft) => {
    this.drafts.add(draft);
    this.refresh();
    return () => {
      this.drafts.delete(draft);
      this.refresh();
    };
  };
  block = (currentPathname: string, nextPathname: string, leavesDocument = false): boolean | Promise<boolean> => {
    if ((!leavesDocument && currentPathname === nextPathname) || !this.needsDecision()) return false;
    // A second attempt cannot replace the destination of the decision already on screen.
    if (this.blocked) return true;
    return new Promise<boolean>((resolve) => {
      this.resolve = resolve;
      this.refresh();
    });
  };
  /** Commit same-tab navigation metadata only after this host accepts the departure. */
  prepareDeparture = (currentPathname: string, nextPathname: string, commit: () => void): boolean => {
    if (currentPathname === nextPathname) return true;
    if (this.blocked) return false;
    if (!this.active || !this.needsDecision()) {
      try {
        commit();
      } catch {
        // The route can still open safely without a return locator.
      }
      return true;
    }
    this.departureCommit = commit;
    return true;
  };
  private settle(stay: boolean, commitDeparture = true) {
    const resolve = this.resolve;
    const departure = this.departureCommit;
    this.departureCommit = null;
    this.resolve = null;
    this.refresh();
    try {
      if (!stay && commitDeparture) {
        try {
          departure?.();
        } catch {
          // The route can still open safely without a return locator.
        }
      }
    } finally {
      resolve?.(stay);
    }
  }
  stay = () => this.settle(true);
  leave = () => this.settle(false);
  activate = () => {
    this.active = true;
    this.refresh();
  };
  deactivate = () => {
    this.cancelSignOut();
    this.active = false;
    this.settle(false, false);
  };
}

const DraftsContext = createContext<SettingsNavigationDrafts | null>(null);

export function useSettingsNavigationOwner() {
  return useContext(DraftsContext);
}

/** A mounted editor cannot lend an old viewer's draft to a new session, even before React tears it down. */
export function useSettingsNavigationCurrent(csrfToken: string | null) {
  return useSettingsCurrent(csrfToken, true);
}

export function useSettingsNavigationDraft(
  kind: DraftKind,
  dirty: boolean,
  needsDecision: () => boolean,
  owner?: object,
) {
  const navigation = useSettingsNavigationOwner();
  const latest = useRef(needsDecision);
  latest.current = needsDecision;
  useLayoutEffect(
    () => navigation?.register({ kind, needsDecision: () => latest.current() }),
    [kind, navigation, owner],
  );
  useLayoutEffect(() => navigation?.refresh(), [dirty, navigation]);
}

const leaveTitles = {
  publishing: m.access_leave_title,
  reading: m.settings_reading_leave_title,
  profile: m.settings_profile_leave_title,
  'public-activity': m.rwunsavedprefs_activity_leave,
  watches: m.settings_watches_leave_title,
  notifications: m.settings_notifications_leave_title,
  'collection-privacy': m.settings_privacy_leave_title,
  'record-defaults': m.settings_all_drafts_leave_title,
  shelf: m.settings_shelf_leave_title,
  verification: m.settings_verification_leave_title,
} satisfies Record<DraftKind, () => string>;

function departureCopy(kinds: ReadonlySet<DraftKind>) {
  if (kinds.size === 2 && kinds.has('reading') && kinds.has('profile'))
    return { title: m.settings_drafts_leave_title(), description: m.settings_drafts_leave_description() };
  const [kind] = kinds;
  if (!kind || kinds.size > 1)
    return { title: m.settings_all_drafts_leave_title(), description: m.settings_other_drafts_leave_description() };
  const descriptions: Partial<Record<DraftKind, () => string>> = {
    reading: m.settings_reading_leave_description,
    profile: m.settings_profile_leave_description,
    shelf: m.settings_shelf_leave_description,
    watches: m.settings_watches_leave_description,
  };
  return {
    title: leaveTitles[kind](),
    description: (descriptions[kind] ?? m.settings_other_drafts_leave_description)(),
  };
}

/** One router blocker and one accessible decision cover every mounted Settings editor. */
export function SettingsNavigationProvider({
  children,
  fallbackFocus,
}: {
  children: ReactNode;
  fallbackFocus?: () => HTMLElement | null;
}) {
  const [navigation] = useState(() => new SettingsNavigationDrafts());
  const sessionOwner = useContext(SettingsSessionContext);
  useLayoutEffect(
    () =>
      sessionOwner?.subscribe(() => {
        if (!sessionOwner.readCurrent()) navigation.deactivate();
      }),
    [navigation, sessionOwner],
  );
  useSyncExternalStore(navigation.subscribe, navigation.snapshot, navigation.snapshot);
  const returnFocus = useRef<HTMLElement | null>(null);
  const cancelled = useRef(false);
  const leavingForLocale = useLocaleDeparture();
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ current, next }) => {
      const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const departure = leavingForLocale();
      const result = navigation.block(current.pathname, next.pathname, !!departure);
      if (result instanceof Promise) {
        cancelled.current = false;
        returnFocus.current = departure?.opener ?? focused;
      }
      return result;
    },
    [leavingForLocale, navigation],
  );
  // Own the resolver synchronously: teardown can release even between shouldBlockFn and the router's await.
  useBlocker({ shouldBlockFn, withResolver: false, enableBeforeUnload: navigation.warnOnUnload });
  useLayoutEffect(() => {
    navigation.activate();
    // The shell uses an ordinary POST. The Account card submits directly after checking its live credential.
    const signingOut = (event: SubmitEvent) => {
      const form = event.target;
      if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method.toLowerCase() !== 'post') return;
      const action = new URL(form.action);
      if (action.origin === window.location.origin && action.pathname === '/auth/sign-out') navigation.beginSignOut();
    };
    document.addEventListener('submit', signingOut);
    document.addEventListener('pointerdown', navigation.cancelSignOut, true);
    document.addEventListener('keydown', navigation.cancelSignOut, true);
    return () => {
      document.removeEventListener('submit', signingOut);
      document.removeEventListener('pointerdown', navigation.cancelSignOut, true);
      document.removeEventListener('keydown', navigation.cancelSignOut, true);
      navigation.deactivate();
    };
  }, [navigation]);
  const kinds = navigation.kinds();
  const { title, description } = departureCopy(kinds);
  return (
    <DraftsContext.Provider value={navigation}>
      {children}
      <AccountConfirmationDialog
        open={navigation.blocked && kinds.size > 0}
        title={title}
        description={description}
        cancelLabel={m.settings_profile_stay()}
        confirmLabel={m.settings_profile_leave()}
        onCancel={() => {
          cancelled.current = true;
          navigation.stay();
        }}
        onConfirm={navigation.leave}
        finalFocus={() => {
          if (!cancelled.current || (sessionOwner && !sessionOwner.readCurrent())) return false;
          const trigger = returnFocus.current;
          if (trigger?.isConnected && trigger !== document.body && !trigger.closest('[hidden], :disabled'))
            return trigger;
          return fallbackFocus?.() ?? false;
        }}
      />
    </DraftsContext.Provider>
  );
}

const alwaysCurrent = () => true;
const ReadingOwnerContext = createContext(alwaysCurrent);
export function useReadingNavigationCurrent() {
  return useContext(ReadingOwnerContext);
}

/** Retire this mounted reading card when its session changes, even while the route loader is stale. */
export function ReadingNavigation({ csrfToken, children }: { csrfToken: string | null; children: ReactNode }) {
  const owner = useSettingsSessionOwner(csrfToken);
  const isCurrent = owner?.isCurrent ?? alwaysCurrent;
  return owner && !owner.readCurrent() ? (
    <div className="min-w-0 max-w-full space-y-3">
      <h2 id="settings-reading-heading">{m.settings_reading_heading()}</h2>
      <p role="status">{m.settings_reading_session_changed()}</p>
      <Button
        type="button"
        variant="outline"
        className="ui-control w-full max-w-sm"
        onClick={() => window.location.reload()}
      >
        {m.settings_reload()}
      </Button>
    </div>
  ) : (
    <ReadingOwnerContext.Provider value={isCurrent}>{children}</ReadingOwnerContext.Provider>
  );
}
