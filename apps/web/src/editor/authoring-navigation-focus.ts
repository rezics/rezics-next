/** A deliberate keyboard action may orient only while it still owns the reader's attention. */
export function createAuthoringNavigationFocus({
  preventScroll = false,
  routeFocus,
}: { preventScroll?: boolean; routeFocus?: HTMLElement | null } = {}) {
  let pending: { source: HTMLElement; current: () => boolean; cleanup: () => void } | null = null;
  function cancel() {
    pending?.cleanup();
    pending = null;
  }
  function available(element: HTMLElement) {
    return (
      element.isConnected &&
      !element.matches(':disabled') &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]')
    );
  }
  const lostSource = (source: HTMLElement) => !available(source);
  return {
    cancel,
    request(source: HTMLElement, keyboard: boolean, current: () => boolean = () => true) {
      cancel();
      const document = source.ownerDocument;
      if (!keyboard || document.hidden || !current() || !available(source) || document.activeElement !== source)
        return false;
      const moved = (event: FocusEvent) => {
        if (
          event.target === source ||
          ((event.target === document.body || event.target === routeFocus) && lostSource(source))
        )
          return;
        cancel();
      };
      const hidden = () => {
        if (document.hidden) cancel();
      };
      document.addEventListener('focusin', moved, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('pointermove', cancel, true);
      document.addEventListener('keydown', cancel, true);
      document.addEventListener('wheel', cancel, true);
      document.addEventListener('visibilitychange', hidden);
      document.defaultView?.addEventListener('blur', cancel);
      document.defaultView?.addEventListener('pagehide', cancel);
      pending = {
        source,
        current,
        cleanup() {
          document.removeEventListener('focusin', moved, true);
          document.removeEventListener('pointerdown', cancel, true);
          document.removeEventListener('pointermove', cancel, true);
          document.removeEventListener('keydown', cancel, true);
          document.removeEventListener('wheel', cancel, true);
          document.removeEventListener('visibilitychange', hidden);
          document.defaultView?.removeEventListener('blur', cancel);
          document.defaultView?.removeEventListener('pagehide', cancel);
        },
      };
      return true;
    },
    arrive(target: HTMLElement | null) {
      const request = pending;
      if (!request) return;
      const document = request.source.ownerDocument;
      const active = document.activeElement;
      const stayed =
        active === request.source ||
        ((active === document.body || active === routeFocus) && lostSource(request.source));
      cancel();
      if (request.current() && stayed && target?.ownerDocument === document && available(target))
        target.focus({ preventScroll });
    },
  };
}
