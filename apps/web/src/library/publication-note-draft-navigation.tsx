import { useLocaleDeparture } from '../router-departure';
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useBlocker } from '@tanstack/react-router';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { m } from '../paraglide/messages.js';

type DraftState = {
  active: boolean;
  dirty: boolean;
  locked: boolean;
  journal?: 'draft' | 'pending' | 'uncertain' | 'acknowledged' | undefined;
};
type DraftRegistration = {
  state: () => DraftState;
  discard: () => void;
};
type DraftOptions = {
  identity: object;
  state: DraftState;
  getState?: () => DraftState;
  subscribe?: (listener: () => void) => () => void;
  discard: () => void;
};

/** A Progress page has one navigation decision for its editor, private journal and publication note. */
class ProgressDeparture {
  private drafts = new Set<DraftRegistration>();
  private listeners = new Set<() => void>();
  private revision = 0;
  private decision: { resolve: (stay: boolean) => void; owners: DraftRegistration[] } | null = null;
  private focusTarget: HTMLElement | null = null;
  private suppressFocusReturn = false;

  snapshot = () => this.revision;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  get waiting() {
    return this.decision !== null;
  }
  get returningFocus() {
    return this.focusTarget;
  }
  get shouldSuppressFocusReturn() {
    return this.suppressFocusReturn;
  }

  private notify() {
    this.revision++;
    this.listeners.forEach((listener) => listener());
  }

  private current() {
    return [...this.drafts].map((draft) => ({ draft, state: draft.state() })).filter(({ state }) => state.active);
  }

  needsDecision = () => this.current().some(({ state }) => state.dirty || state.locked);
  isLocked = () => this.current().some(({ state }) => state.locked);
  journalState = () => this.current().find(({ state }) => state.journal)?.state.journal;
  hasOtherDrafts = () => this.current().some(({ state }) => !state.journal && (state.dirty || state.locked));

  register(draft: DraftRegistration) {
    this.drafts.add(draft);
    this.refresh();
    return () => {
      this.drafts.delete(draft);
      if (this.decision) this.settle(true, true);
      else this.refresh();
    };
  }

  refresh = () => {
    // Retirement cancels the old navigation. It cannot approve movement for a replacement reader.
    if (this.decision && (!this.needsDecision() || this.decision.owners.some((owner) => !owner.state().active)))
      this.retire();
    else this.notify();
  };

  requestNavigation = (focused: HTMLElement | null) => {
    if (!this.needsDecision()) return false;
    if (this.decision) return true;
    this.focusTarget = focused;
    this.suppressFocusReturn = false;
    return new Promise<boolean>((resolve) => {
      this.decision = {
        resolve,
        owners: this.current()
          .filter(({ state }) => state.dirty || state.locked)
          .map(({ draft }) => draft),
      };
      this.notify();
    });
  };

  stay = () => this.settle(true);
  retire = () => this.settle(true, true);

  discard = () => {
    if (this.isLocked()) return;
    for (const { draft, state } of this.current()) if (state.dirty) draft.discard();
    this.settle(false);
  };

  private settle(stay: boolean, retired = false) {
    const decision = this.decision;
    if (!decision) return;
    this.decision = null;
    this.suppressFocusReturn = !stay || retired;
    this.notify();
    decision.resolve(stay);
  }
}

const DepartureContext = createContext<ProgressDeparture | null>(null);

export function PublicationNoteDraftNavigation({
  children,
  messages = 'publication-note',
  onBlockedTraversal,
}: {
  children: ReactNode;
  messages?: 'publication-note' | 'progress';
  onBlockedTraversal?: (() => void) | undefined;
}) {
  const existing = useContext(DepartureContext);
  return existing ? (
    children
  ) : (
    <ProgressDepartureBoundary messages={messages} onBlockedTraversal={onBlockedTraversal}>
      {children}
    </ProgressDepartureBoundary>
  );
}

function ProgressDepartureBoundary({
  children,
  messages,
  onBlockedTraversal,
}: {
  children: ReactNode;
  messages: 'publication-note' | 'progress';
  onBlockedTraversal?: (() => void) | undefined;
}) {
  const [navigation] = useState(() => new ProgressDeparture());
  useSyncExternalStore(navigation.subscribe, navigation.snapshot, navigation.snapshot);
  const stayButton = useRef<HTMLButtonElement>(null);
  const journal = navigation.journalState();

  useLayoutEffect(() => () => navigation.retire(), [navigation]);

  const leavingForLocale = useLocaleDeparture();
  useBlocker({
    shouldBlockFn: async ({ current, next, action }) => {
      if (
        !leavingForLocale() &&
        current.pathname === next.pathname &&
        JSON.stringify(current.search) === JSON.stringify(next.search)
      )
        return false;
      const stay = await navigation.requestNavigation(
        leavingForLocale()?.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null),
      );
      if (stay && (action === 'BACK' || action === 'FORWARD' || action === 'GO')) onBlockedTraversal?.();
      return stay;
    },
    withResolver: false,
    enableBeforeUnload: () => navigation.needsDecision(),
  });

  return (
    <DepartureContext.Provider value={navigation}>
      {children}
      <AlertDialog
        open={navigation.waiting}
        onOpenChange={(open) => {
          if (!open) navigation.stay();
        }}
      >
        <AlertDialogContent
          initialFocus={stayButton}
          finalFocus={() =>
            navigation.shouldSuppressFocusReturn
              ? false
              : navigation.returningFocus?.isConnected
                ? navigation.returningFocus
                : undefined
          }
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {journal
                ? m.library_journal_draft_navigation_title()
                : messages === 'progress'
                  ? m.library_progress_draft_navigation_title()
                  : m.library_publication_note_draft_navigation_title()}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {journal === 'pending'
                ? m.library_journal_draft_navigation_pending()
                : journal === 'uncertain'
                  ? m.library_journal_draft_navigation_uncertain()
                  : journal === 'acknowledged'
                    ? m.library_journal_draft_navigation_acknowledged()
                    : journal
                      ? m.library_journal_draft_navigation_description()
                      : null}
              {journal && navigation.hasOtherDrafts() ? ' ' : null}
              {!journal || navigation.hasOtherDrafts()
                ? messages === 'progress'
                  ? navigation.isLocked()
                    ? m.library_progress_draft_navigation_pending()
                    : m.library_progress_draft_navigation_description()
                  : navigation.isLocked()
                    ? m.library_publication_note_draft_navigation_pending()
                    : m.library_publication_note_draft_navigation_description()
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={stayButton} className="ui-control" onClick={navigation.stay}>
              {messages === 'progress'
                ? m.library_progress_draft_navigation_stay()
                : m.library_publication_note_draft_navigation_stay()}
            </AlertDialogCancel>
            {!navigation.isLocked() ? (
              <AlertDialogAction className="ui-control" onClick={navigation.discard}>
                {journal
                  ? m.library_journal_draft_navigation_leave()
                  : messages === 'progress'
                    ? m.library_progress_draft_navigation_discard()
                    : m.library_publication_note_draft_navigation_discard()}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DepartureContext.Provider>
  );
}

export function hasMeaningfulPublicationNote(note: string) {
  return note.trim().length > 0;
}

export function usePublicationNoteDraftNavigation(options: DraftOptions) {
  const navigation = useContext(DepartureContext);
  const latest = useRef(options);
  latest.current = options;
  const { active, dirty, locked, journal } = options.state;

  useLayoutEffect(() => {
    if (!navigation) return;
    const remove = navigation.register({
      state: () => latest.current.getState?.() ?? latest.current.state,
      discard: () => latest.current.discard(),
    });
    const unsubscribe = latest.current.subscribe?.(navigation.refresh);
    return () => {
      unsubscribe?.();
      remove();
    };
  }, [navigation, options.identity]);

  useLayoutEffect(() => navigation?.refresh(), [navigation, active, dirty, locked, journal, options.identity]);

  return {
    requestNavigation: () =>
      Promise.resolve(
        navigation?.requestNavigation(document.activeElement instanceof HTMLElement ? document.activeElement : null) ??
          false,
      ),
  };
}
