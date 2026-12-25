import { useSetToastBottomInset } from '@rezics/ui/toaster';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

/** Keeps phone content and keyboard focus clear of the shell's measured chrome. */
export function PhoneNavigationClearance({ children }: { children: ReactNode }) {
  const setToastBottomInset = useSetToastBottomInset();
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = root.current!;
    const navigation = element.querySelector<HTMLElement>('[data-phone-navigation]')!;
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
      const navigationHeight =
        !phone.matches || isStandalone ? '0px' : `${Math.ceil(navigation.getBoundingClientRect().height)}px`;
      const headerHeight = `${Math.ceil(header.getBoundingClientRect().height)}px`;
      if (isStandalone) element.dataset.standalone = 'true';
      else delete element.dataset.standalone;
      if (navigationHeight !== previousNavigation) {
        previousNavigation = navigationHeight;
        setToastBottomInset(navigationHeight);
        element.style.setProperty('--bottom-nav-height', navigationHeight);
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
        const nav = navigation.getBoundingClientRect();
        const bottom = (nav.height ? Math.min(window.innerHeight, nav.top) : window.innerHeight) - margin;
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
    observer.observe(navigation);
    observer.observe(header);
    phone.addEventListener('change', update);
    standalone.addEventListener('change', update);
    document.addEventListener('keydown', revealAfterTab, true);
    update();

    return () => {
      observer.disconnect();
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
  }, [setToastBottomInset]);

  return (
    <div
      ref={root}
      data-phone-navigation-clearance
      className="contents [--shell-header-height:3.5rem] md:[--shell-header-height:4rem]"
    >
      {children}
    </div>
  );
}
