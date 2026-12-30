import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

// A manual popover doesn't limit keyboard navigation to the top layer.
function isolate(layer: HTMLElement) {
  const hidden: HTMLElement[] = [];
  let branch: HTMLElement | null = layer;
  while (branch?.parentElement && branch !== layer.ownerDocument.body) {
    for (const sibling of branch.parentElement.children) {
      if (
        sibling === branch ||
        !(sibling instanceof HTMLElement) ||
        sibling.inert ||
        sibling.matches('script,style,link')
      )
        continue;
      sibling.inert = true;
      hidden.push(sibling);
    }
    branch = branch.parentElement;
  }
  return () => {
    for (const node of hidden) node.inert = false;
  };
}

/** Keep the same media element in every view. A manual popover escapes clipped gallery and page ancestors. */
export function useViewingModes(
  host: HTMLDivElement | null,
  onExpand: (() => void) | undefined,
  expanded: boolean | undefined,
  watch: boolean,
  mini: boolean,
) {
  const [wide, setWide] = useState(false);
  const [browser, setBrowser] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const canExpand = watch || !!onExpand || !!host?.closest('[data-video-theater]');
  const from = useRef<DOMRect | null>(null);
  useLayoutEffect(() => {
    // Back navigation can detach a work while browser fullscreen isolates the page.
    if (mini) setBrowser(false);
  }, [mini]);
  const remember = () => {
    from.current = host?.querySelector('video')?.getBoundingClientRect() ?? null;
  };
  const expand = () => {
    remember();
    if (onExpand) onExpand();
    else setWide((value) => !value);
  };
  const toggleBrowser = () => {
    remember();
    if (!browser && slot.current) slot.current.style.height = slot.current.getBoundingClientRect().height + 'px';
    setBrowser((value) => !value);
  };

  useLayoutEffect(() => {
    if (host && host.closest('[data-slot="video-activation"]') === host.ownerDocument.activeElement)
      host.focus({ preventScroll: true });
  }, [host]);
  useLayoutEffect(() => {
    if (wide) host?.scrollIntoView({ block: 'start' });
  }, [wide, host]);

  useLayoutEffect(() => {
    const layer = viewport.current;
    const space = slot.current;
    if (!browser || !host || !layer) return;
    const previous = host.ownerDocument.activeElement;
    if (typeof layer.showPopover === 'function') {
      layer.popover = 'manual';
      layer.showPopover();
    }
    const restore = isolate(layer);
    host.focus({ preventScroll: true });
    return () => {
      restore();
      if (typeof layer.hidePopover === 'function' && layer.matches(':popover-open')) layer.hidePopover();
      layer.removeAttribute('popover');
      space?.style.removeProperty('height');
      if (previous instanceof HTMLElement && previous.isConnected && host.contains(previous))
        previous.focus({ preventScroll: true });
    };
  }, [browser, host]);

  // Animate the previous picture bounds onto the new stage without stretching the frame.
  useLayoutEffect(() => {
    const start = from.current;
    from.current = null;
    const video = host?.querySelector('video');
    if (!start || !video || !video.videoWidth || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const end = video.getBoundingClientRect();
    const ratio = video.videoWidth / video.videoHeight;
    const width = (box: DOMRect) => Math.min(box.width, box.height * ratio);
    if (!width(end)) return;
    const dx = start.left - end.left + (start.width - end.width) / 2;
    const dy = start.top - end.top + (start.height - end.height) / 2;
    const transition = video.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${width(start) / width(end)})` }, { transform: 'none' }],
      { duration: 230, easing: 'cubic-bezier(.22,.8,.26,1)' },
    );
    return () => transition.cancel();
  }, [wide, expanded, browser, host]);

  function keydown(event: KeyboardEvent<HTMLElement>, reading: { open: boolean; close: () => void }) {
    if (!host || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-video-panel], input, textarea, [contenteditable]')) return;
    const full = !!host.ownerDocument.fullscreenElement;
    const key = event.key.toLowerCase();
    if (key === 'escape' && reading.open) reading.close();
    else if (full) return;
    else if (key === 'w' || (key === 'escape' && browser)) toggleBrowser();
    else if (canExpand && !browser && key === 't') expand();
    else if (key === 'escape' && wide) expand();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return { slot, viewport, browser, toggleBrowser, wide, canExpand, expand, keydown };
}
