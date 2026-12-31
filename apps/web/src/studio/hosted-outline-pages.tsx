import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { HostedOutlineWindowPage } from './hosted-contract';
import type { HostedOutlineWindow } from './hosted-outline-window';
import { VersionPages } from './version-pages';

/** Keep the original reading in focus when its page buttons disappear during a request. */
export function HostedOutlinePages({
  window,
  page,
  section,
  locale,
  busy = false,
  count = page.items.length,
  children,
}: {
  window: HostedOutlineWindow;
  page: HostedOutlineWindowPage;
  section: string;
  locale: Locale;
  busy?: boolean;
  count?: number;
  children: ReactNode;
}) {
  const long = count > 6;
  const choices = (footer: boolean) => (
    <VersionPages
      section={footer ? [section, m.rwshelfspot_page_links({}, { locale })].join(' · ') : section}
      navigation={window.navigation}
      next={page.nextCursor}
      busy={busy}
      onMove={(movement, { trigger }) => {
        const outline = trigger.closest('section');
        outline?.focus({ preventScroll: true });
        if (footer) outline?.scrollIntoView({ block: 'start' });
        void window.move(movement);
      }}
    />
  );
  return (
    <>
      {long && choices(false)}
      {children}
      {choices(long)}
    </>
  );
}
