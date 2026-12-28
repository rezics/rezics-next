import { useLocaleDeparture } from '../router-departure';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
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

export type CopyDraftNavigationHandle = { requestClose: () => void };

type Protection = 'draft' | 'move' | 'request' | 'uncertain' | 'loan' | 'reviewing' | null;
type Prompt = 'close' | 'navigation' | 'blocked';
type State = {
  authorized: boolean;
  dirty: boolean;
  locked: boolean;
  requestNavigation: (opener?: HTMLElement | null) => boolean | Promise<boolean>;
};

function RouterBlocker({ state }: { state: State }) {
  const latest = useRef(state);
  latest.current = state;
  const leavingForLocale = useLocaleDeparture();
  useBlocker({
    shouldBlockFn: ({ current, next }) => {
      const locale = leavingForLocale();
      if (
        !locale &&
        current.pathname === next.pathname &&
        JSON.stringify(current.search) === JSON.stringify(next.search)
      )
        return false;
      const currentState = latest.current;
      if (!currentState.authorized || (!currentState.dirty && !currentState.locked)) return false;
      return currentState.requestNavigation(locale?.opener);
    },
    withResolver: false,
    enableBeforeUnload: () => {
      const currentState = latest.current;
      return currentState.authorized && (currentState.dirty || currentState.locked);
    },
  });
  return null;
}

export const CopyDraftNavigation = forwardRef<
  CopyDraftNavigationHandle,
  {
    authorized: boolean;
    protection: Protection;
    resume?: RefObject<HTMLButtonElement | null>;
    routeProtection: boolean;
    loanScope?: string | undefined;
    onDiscard: () => void;
  }
>(function CopyDraftNavigation({ authorized, protection, resume, routeProtection, loanScope, onDiscard }, ref) {
  const dirty = protection === 'draft' || protection === 'move';
  const locked = protection !== null && !dirty;
  const opener = useRef<HTMLElement | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const activePrompt = useRef<Prompt | null>(null);
  const resolveNavigation = useRef<((stay: boolean) => void) | null>(null);
  const latest = useRef({ authorized, dirty, locked, onDiscard });
  latest.current = { authorized, dirty, locked, onDiscard };

  const settleNavigation = useCallback((stay: boolean) => {
    const resolve = resolveNavigation.current;
    resolveNavigation.current = null;
    resolve?.(stay);
  }, []);
  const show = useCallback((next: Prompt, trigger?: HTMLElement | null) => {
    opener.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    activePrompt.current = next;
    setPrompt(next);
  }, []);
  const requestNavigation = useCallback(
    (trigger?: HTMLElement | null) => {
      const current = latest.current;
      if (!current.authorized || (!current.dirty && !current.locked)) return false;
      if (activePrompt.current) return true;
      // An attempted departure during a request cannot become consent to leave on completion.
      if (current.locked) {
        show('blocked', trigger);
        return true;
      }
      return new Promise<boolean>((resolve) => {
        resolveNavigation.current = resolve;
        show('navigation', trigger);
      });
    },
    [show],
  );
  const requestClose = useCallback(() => {
    const current = latest.current;
    if (!current.authorized) return;
    if (!current.dirty && !current.locked) {
      current.onDiscard();
      return;
    }
    if (activePrompt.current) return;
    show(current.locked ? 'blocked' : 'close');
  }, [show]);
  useImperativeHandle(ref, () => ({ requestClose }), [requestClose]);

  const stay = () => {
    const wasNavigation = activePrompt.current === 'navigation';
    activePrompt.current = null;
    setPrompt(null);
    if (wasNavigation) settleNavigation(true);
  };
  const discard = () => {
    const current = latest.current;
    const wasNavigation = activePrompt.current === 'navigation';
    if (!current.authorized) {
      activePrompt.current = null;
      setPrompt(null);
      settleNavigation(false);
      return;
    }
    if (current.locked || !current.dirty || !activePrompt.current || activePrompt.current === 'blocked') return;
    opener.current = null;
    activePrompt.current = null;
    setPrompt(null);
    if (wasNavigation) settleNavigation(false);
    else current.onDiscard();
  };

  useEffect(() => {
    const currentPrompt = activePrompt.current;
    if (!currentPrompt) return;
    if (!authorized) {
      activePrompt.current = null;
      setPrompt(null);
      settleNavigation(false);
      return;
    }
    if (currentPrompt === 'blocked' && !locked) {
      activePrompt.current = null;
      setPrompt(null);
      return;
    }
    if (currentPrompt === 'navigation' && !dirty && !locked) {
      activePrompt.current = null;
      setPrompt(null);
      settleNavigation(false);
    }
  }, [authorized, dirty, locked, settleNavigation]);
  useEffect(() => () => settleNavigation(false), [settleNavigation]);

  const state: State = { authorized, dirty, locked, requestNavigation };
  const stayButton = useRef<HTMLButtonElement>(null);
  const title = {
    draft: m.library_copy_draft_navigation_title,
    move: m.library_move_leave_title,
    request: m.library_copy_draft_navigation_sending,
    uncertain: m.library_copy_draft_navigation_uncertain,
    loan: m.library_copy_draft_navigation_loan,
    reviewing: m.library_move_leave_wait,
  };
  const description =
    protection === 'move'
      ? m.library_move_leave()
      : protection === 'reviewing'
        ? m.library_move_leave_busy()
        : locked
          ? m.library_copy_draft_navigation_pending()
          : (loanScope ?? m.library_copy_draft_navigation_description());
  function restoreFocus() {
    if (!latest.current.authorized || !opener.current) return false;
    const review = resume?.current;
    if (review?.isConnected && !review.disabled) return review;
    return opener.current.isConnected && opener.current !== document.body ? opener.current : false;
  }
  return (
    <>
      {routeProtection ? <RouterBlocker state={state} /> : null}
      <AlertDialog
        open={prompt !== null && authorized}
        onOpenChange={(open) => {
          if (!open) stay();
        }}
      >
        <AlertDialogContent
          initialFocus={stayButton}
          finalFocus={restoreFocus}
          className="max-h-[90dvh] min-w-0 grid-cols-[minmax(0,1fr)] overflow-y-auto wrap-anywhere"
        >
          <AlertDialogHeader aria-live="polite" aria-atomic="true">
            <AlertDialogTitle>{protection && title[protection]()}</AlertDialogTitle>
            <AlertDialogDescription>
              {description}
              {(protection === 'uncertain' || protection === 'loan') && (
                <> {m.library_copy_draft_navigation_recovery()}</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="min-w-0 flex-col sm:flex-wrap">
            <AlertDialogCancel ref={stayButton} variant="default" className="ui-control" onClick={stay}>
              {m.library_copy_draft_navigation_stay()}
            </AlertDialogCancel>
            {dirty && prompt !== 'blocked' ? (
              <AlertDialogAction
                variant="destructive"
                className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
                onClick={discard}
              >
                {protection === 'move' ? m.library_move_leave_action() : m.library_copy_draft_navigation_discard()}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});
