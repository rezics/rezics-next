export type StageFocusHandoff = {
  from: string;
  to: string;
  opener: HTMLElement | null;
  activeAtCapture: Element | null;
  interaction: number;
  restoreOpener: boolean;
};

export type StageFocusTracker = {
  interaction: number;
  handoff: StageFocusHandoff | null;
};

export function createStageFocusTracker(): StageFocusTracker {
  return { interaction: 0, handoff: null };
}

export function watchStageFocusMovement(tracker: StageFocusTracker): () => void {
  const moved = (event: Event) => {
    const handoff = tracker.handoff;
    if (!handoff) return;
    if (event.type === 'focusin') {
      if (handoff.opener && event.target instanceof Node && handoff.opener.contains(event.target)) return;
      if (!canFocus(handoff.opener) && (event.target === document.body || event.target === document.documentElement)) {
        return;
      }
    }
    tracker.interaction += 1;
  };
  document.addEventListener('focusin', moved, true);
  document.addEventListener('pointerdown', moved, true);
  document.addEventListener('wheel', moved, { capture: true, passive: true });
  document.addEventListener('keydown', moved, true);
  document.addEventListener('visibilitychange', moved, true);
  // Listen for the window losing focus. Unmounting the previous stage blurs its button.
  window.addEventListener('blur', moved);
  return () => {
    document.removeEventListener('focusin', moved, true);
    document.removeEventListener('pointerdown', moved, true);
    document.removeEventListener('wheel', moved, true);
    document.removeEventListener('keydown', moved, true);
    document.removeEventListener('visibilitychange', moved, true);
    window.removeEventListener('blur', moved);
  };
}

export function captureStageFocusHandoff(
  tracker: StageFocusTracker,
  from: string,
  to: string,
  opener: HTMLElement | null,
  restoreOpener = true,
): void {
  tracker.handoff = {
    from,
    to,
    opener,
    activeAtCapture: document.activeElement,
    interaction: tracker.interaction,
    restoreOpener,
  };
}

function canFocus(element: HTMLElement | null): element is HTMLElement {
  if (!element?.isConnected || element.matches(':disabled') || element.closest('[hidden], [aria-hidden="true"]'))
    return false;
  const style = window.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
}

export function focusImportSection(target: HTMLElement) {
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start' });
}

export function consumeStageFocusHandoff(
  tracker: StageFocusTracker,
  stage: string,
  stageTarget: HTMLElement | null,
  current: () => boolean,
  applyInterruption: HTMLElement | null = null,
): void {
  const handoff = tracker.handoff;
  if (!handoff) return;
  // An unacknowledged apply stops before Results. Consume the original action's
  // handoff once, without putting a second submission under the Enter key.
  const recovery = handoff.to === 'results' ? applyInterruption : null;
  if (!recovery && handoff.to !== stage) return;
  const target = recovery ?? stageTarget;
  tracker.handoff = null;
  if (!current() || handoff.interaction !== tracker.interaction || !canFocus(target)) return;

  const active = document.activeElement;
  // Retry can already be enabled again after losing focus while the request was pending.
  const released = active === document.body && (recovery !== null || !canFocus(handoff.opener));
  const focusStayedWithAction = active === handoff.opener || active === handoff.activeAtCapture || released;
  if (!focusStayedWithAction) return;

  if (!recovery && handoff.restoreOpener && canFocus(handoff.opener)) handoff.opener.focus();
  else if (recovery || stage === 'confirm' || stage === 'review' || stage === 'results') focusImportSection(target);
  else target.focus();
}
