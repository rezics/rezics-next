import readerMark from '@rezics/ui/brand/reader.svg?url';
import type { ZoneHeaderMode } from '@rezics/composition';
import { useLocation } from '@tanstack/react-router';
import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { cn } from '@rezics/ui/utils';
import { Compass, type LucideIcon } from 'lucide-react';
import { ProductManifest } from './product-manifest';

type HeaderState = 'normal' | 'replaced' | 'hidden';
export type ZoneHeaderHome = { label: string; href?: string; lang?: string; current?: boolean };
type Origin = {
  id: string;
  mode: ZoneHeaderMode;
  path: string;
  home: ZoneHeaderHome;
  artwork: string | undefined;
  avatar: string | undefined;
  mark: LucideIcon | undefined;
  masthead: HTMLElement;
};

type HeaderContext = {
  path: string;
  origin: Origin | null;
  state: HeaderState;
  slot: HTMLDivElement | null;
  setSlot: (node: HTMLDivElement | null) => void;
  setHeader: (node: HTMLElement | null) => void;
  register: (origin: Origin) => () => void;
};

const ZoneHeaderContext = createContext<HeaderContext | null>(null);
const directionThreshold = 16;

/** Coordinates the current Zone masthead with the application toolbar. */
export function ShellZoneHeaderProvider({ children }: { children: ReactNode }) {
  const path = useLocation({ select: (location) => location.pathname });
  const [registration, setRegistration] = useState<Origin | null>(null);
  const [header, setHeader] = useState<HTMLElement | null>(null);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [presentation, setPresentation] = useState<{ origin: Origin; state: HeaderState }>();
  const origin = registration?.path === path ? registration : null;
  const state = presentation?.origin === origin ? presentation.state : 'normal';
  const register = useCallback((next: Origin) => {
    setRegistration(next);
    return () => setRegistration((current) => (current === next ? null : current));
  }, []);

  useLayoutEffect(() => {
    const view = header?.ownerDocument.defaultView;
    if (!origin || !header || !view) return;
    const document = header.ownerDocument;
    const { masthead, mode } = origin;
    let frame: number | undefined;
    let current: HeaderState = 'normal';
    let pivot = 0;

    const show = (next: HeaderState) => {
      if (current === next) return;
      current = next;
      setPresentation({ origin, state: next });
    };

    const update = () => {
      frame = undefined;
      const maximum = Math.max(0, document.documentElement.scrollHeight - view.innerHeight);
      const y = Math.max(0, Math.min(view.scrollY, maximum));
      const focused = document.activeElement;
      const openControl =
        '[data-zone-panel-open], [data-expanded="true"], [aria-expanded="true"]:not([data-shell-rail-toggle]), details[open]';
      const hasActiveControl = (region: Element | null) =>
        region &&
        (region.querySelector(openControl) || (focused?.matches(':focus-visible') && region.contains(focused)));
      // A handoff can change the search presentation and remove account actions. Keep the active owner in place.
      const locked = hasActiveControl(masthead) || hasActiveControl(header);
      if (locked) {
        pivot = y;
        return;
      }
      if (mode === 'replace') {
        // The inline masthead stays in the layout, so its edge defines the handoff in both states.
        const edge = masthead.getBoundingClientRect().bottom - header.offsetHeight;
        const tolerance = current === 'replaced' ? directionThreshold : 0;
        show(y > 0 && edge <= tolerance ? 'replaced' : 'normal');
        return;
      }
      if (y < header.offsetHeight) {
        pivot = y;
        show('normal');
      } else if (current === 'hidden') {
        pivot = Math.max(pivot, y);
        if (pivot - y >= directionThreshold) {
          pivot = y;
          show('normal');
        }
      } else {
        pivot = Math.min(pivot, y);
        if (y - pivot >= directionThreshold) {
          pivot = y;
          show('hidden');
        }
      }
    };
    const schedule = () => {
      frame ??= view.requestAnimationFrame(update);
    };
    const revealForTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || current !== 'hidden') return;
      pivot = Math.max(0, view.scrollY);
      show('normal');
    };

    view.addEventListener('scroll', schedule, { passive: true });
    view.addEventListener('resize', schedule);
    document.addEventListener('keydown', revealForTab);
    document.addEventListener('focusout', schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(masthead);
    observer.observe(header);
    update();
    return () => {
      observer.disconnect();
      view.removeEventListener('scroll', schedule);
      view.removeEventListener('resize', schedule);
      document.removeEventListener('keydown', revealForTab);
      document.removeEventListener('focusout', schedule);
      if (frame !== undefined) view.cancelAnimationFrame(frame);
      setPresentation((value) => (value?.origin === origin ? undefined : value));
    };
  }, [origin, header]);

  return (
    <ZoneHeaderContext value={{ path, origin, state, slot, setSlot, setHeader, register }}>
      <link rel="icon" href={/\/books\/[^/]+\/read\/?$/.test(path) ? readerMark : (origin?.avatar ?? '/favicon.svg')} />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <ProductManifest />
      {children}
    </ZoneHeaderContext>
  );
}

export function useShellZoneHeader() {
  return useContext(ZoneHeaderContext);
}

export function ZoneHeaderTitle({ home, compact = false }: { home: ZoneHeaderHome; compact?: boolean }) {
  const Name = home.href ? 'a' : 'span';
  return (
    <Name
      data-zone-header-title
      href={home.href}
      aria-current={home.href && home.current ? 'page' : undefined}
      lang={home.lang}
      title={home.label}
      className={cn(
        'line-clamp-2 rounded-sm font-semibold leading-tight wrap-anywhere focus-visible:outline-ring',
        home.href && 'hover:underline',
        compact ? 'text-sm/5 sm:text-base/5 xl:text-lg/5' : 'text-lg sm:text-xl lg:text-2xl',
      )}
    >
      {home.label}
    </Name>
  );
}

export function ZoneHeaderBrand({
  artwork,
  avatar,
  mark: Mark = Compass,
  compact = false,
}: {
  artwork?: string | undefined;
  avatar?: string | undefined;
  mark?: LucideIcon | undefined;
  compact?: boolean;
}) {
  const [failedArtwork, setFailedArtwork] = useState<string>();
  if (!artwork || failedArtwork === artwork) {
    return (
      <Avatar
        aria-hidden="true"
        data-zone-header-mark
        className={cn('shrink-0 rounded-lg after:hidden', compact ? 'size-7 max-w-[32%]' : 'size-10 sm:size-12')}
      >
        {avatar && <AvatarImage src={avatar} alt="" className="rounded-lg" />}
        <AvatarFallback className="rounded-lg bg-muted text-foreground">
          <Mark className={compact ? 'size-4' : 'size-5 sm:size-6'} />
        </AvatarFallback>
      </Avatar>
    );
  }
  return (
    <img
      data-zone-header-artwork
      src={artwork}
      alt=""
      className={cn(
        'block h-auto shrink-0 select-none object-contain',
        compact ? 'max-h-10 w-20 max-w-[32%]' : 'max-h-18 w-[clamp(2.5rem,17cqi,11rem)]',
      )}
      onError={() => setFailedArtwork(artwork)}
    />
  );
}
