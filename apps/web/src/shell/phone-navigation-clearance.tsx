import { useSetToastBottomInset } from '@rezics/ui/toaster';
import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// A page with its own phone bar can occupy the navigation slot without moving its controls out of their owner.
export const PhoneBarRef = createContext<((bar: HTMLElement | null) => void) | null>(null);

/** Keeps phone content and keyboard focus clear of the shell's measured chrome. */
export function PhoneNavigationClearance({ children, tabs = true }: { children: ReactNode; tabs?: boolean }) {
  const setToastBottomInset = useSetToastBottomInset();
  const [replacement, setReplacement] = useState<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = root.current!;
    const navigation = replacement ?? (tabs ? element.querySelector<HTMLElement>('[data-phone-navigation]') : null);
    const header = element.querySelector<HTMLElement>('[data-shell-header]')!;
    const phone = window.matchMedia('(max-width: 767px)');
    const standalone = window.matchMedia('(display-mode: standalone)');
    let previousNavigation = '';
    let previousHeader = '';
    let frame: number | undefined;
    let focusFrame: number | undefined;
    const update = () => {
      const browserStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const isStandalone = standalone.matches || browserStandalone;
      const viewport = window.visualViewport;
      const inset =
        replacement && viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      if (replacement) {
        replacement.style.setProperty('--phone-viewport-height', `${viewport?.height ?? window.innerHeight}px`);
        replacement.style.setProperty('--phone-bottom-inset', `${inset}px`);
      }
      const navigationHeight =
        !navigation || !phone.matches || (isStandalone && !replacement)
          ? '0px'
          : `${Math.ceil(navigation.getBoundingClientRect().height + inset)}px`;
      const headerHeight = `${Math.ceil(header.getBoundingClientRect().height)}px`;
      if (isStandalone) element.dataset.standalone = 'true';
      else delete element.dataset.standalone;
      if (navigationHeight !== previousNavigation) {
        // Keep the final row above an expanding writer when already reading at the end.
        const atEnd =
          replacement &&
          window.scrollY > 0 &&
          document.documentElement.scrollHeight - window.scrollY - window.innerHeight <= 1;
        previousNavigation = navigationHeight;
        setToastBottomInset(navigationHeight);
        element.style.setProperty('--bottom-nav-height', navigationHeight);
        if (atEnd) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      }
      if (headerHeight !== previousHeader) {
        previousHeader = headerHeight;
        element.style.setProperty('--shell-header-height', headerHeight);
      }
    };

    const revealAfterTab = (event: KeyboardEvent) => {
      if (!phone.matches || !event.isTrusted || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey)
        return;
      const previous = document.activeElement;
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
      focusFrame = requestAnimationFrame(() => {
        focusFrame = undefined;
        const target = document.activeElement;
        if (
          event.defaultPrevented ||
          !(target instanceof HTMLElement) ||
          target === previous ||
          !target.matches(':focus-visible') ||
          !element.contains(target)
        )
          return;
        const main = target.closest('#main-content');
        if (!main || main === target) return;

        const margin = 4;
        const top = Math.max(0, header.getBoundingClientRect().bottom) + margin;
        const nav = navigation?.getBoundingClientRect();
        const bottom = (nav?.height ? Math.min(window.innerHeight, nav.top) : window.innerHeight) - margin;
        const available = bottom - top;
        const bounds = target.getBoundingClientRect();
        if (available <= 0 || bounds.height <= 0) return;
        // Tall controls can keep their current position when part of the control is already visible.
        const revealHeight = bounds.height <= available ? bounds.height : Math.min(24, available);
        const up = bounds.bottom - (top + revealHeight);
        const down = bounds.top - (bottom - revealHeight);
        const delta = up < 0 ? up : Math.max(0, down);
        if (delta === 0) return;

        // Document scrolling cannot move a fixed control such as a docked toolbar.
        for (
          let ancestor: Element | null = target;
          ancestor && ancestor !== element;
          ancestor = ancestor.parentElement
        ) {
          if (getComputedStyle(ancestor).position === 'fixed') return;
        }
        window.scrollBy({ top: delta, behavior: 'instant' });
      });
    };

    const observer = new ResizeObserver(() => {
      frame ??= requestAnimationFrame(() => {
        frame = undefined;
        update();
      });
    });
    if (navigation) observer.observe(navigation);
    observer.observe(header);
    if (replacement) {
      window.visualViewport?.addEventListener('resize', update);
      window.visualViewport?.addEventListener('scroll', update);
      window.addEventListener('resize', update);
    }
    phone.addEventListener('change', update);
    standalone.addEventListener('change', update);
    document.addEventListener('keydown', revealAfterTab, true);
    update();

    return () => {
      observer.disconnect();
      if (replacement) {
        window.visualViewport?.removeEventListener('resize', update);
        window.visualViewport?.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
        replacement.style.removeProperty('--phone-viewport-height');
        replacement.style.removeProperty('--phone-bottom-inset');
      }
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', revealAfterTab, true);
      phone.removeEventListener('change', update);
      standalone.removeEventListener('change', update);
      setToastBottomInset('0px');
      element.style.removeProperty('--bottom-nav-height');
      element.style.removeProperty('--shell-header-height');
      delete element.dataset.standalone;
    };
  }, [setToastBottomInset, replacement, tabs]);

  return (
    <div
      ref={root}
      data-phone-navigation-clearance
      data-without-phone-tabs={!tabs || undefined}
      data-phone-bar={replacement ? '' : undefined}
      className="contents [--shell-header-height:3.5rem] md:[--shell-header-height:4rem]"
    >
      <PhoneBarRef.Provider value={setReplacement}>{children}</PhoneBarRef.Provider>
    </div>
  );
}
