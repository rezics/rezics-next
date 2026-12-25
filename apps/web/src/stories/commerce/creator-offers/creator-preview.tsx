import { useEffect, useState, type ReactNode } from 'react';
import { creatorOfferFixture } from '../../../kernel/fake/creator-offers';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory } from '../../page';

// The draft needs illustrative currency rules. Once the owner leaves it, the
// actual routes can take over, including the return from offers to the inventory.
export function CreatorPreview({ path, children }: { path: string; children: ReactNode }) {
  const [destination, setDestination] = useState<string>();
  const locale = getLocale();
  const owner = { visitor: 'Signed In', accountId: creatorOfferFixture.contentEdition!.creatorAccountId } as const;
  useEffect(() => {
    if (destination) return;
    const open = (event: Event, href: string) => {
      if (event.defaultPrevented || !event.cancelable) return;
      const url = new URL(href, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith(`/${locale}/`)) return;
      const next = url.pathname.slice(locale.length + 1);
      if (!/^\/(?:creator\/|offers\/|editions(?:\/|$)|studio$)/.test(next)) return;
      event.preventDefault();
      setDestination(next + url.search + url.hash);
    };
    // Wait for the editor’s document-level draft guard. A confirmed departure
    // uses location.assign, while an unchanged draft follows a regular link.
    const click = (event: MouseEvent) => {
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      open(event, link.href);
    };
    const navigate = (event: Event) => {
      const visit = event as Event & { canIntercept: boolean; destination: { url: string }; navigationType: string };
      if (visit.canIntercept && ['push', 'replace'].includes(visit.navigationType)) open(event, visit.destination.url);
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    window.addEventListener('click', click);
    navigation?.addEventListener('navigate', navigate);
    return () => {
      window.removeEventListener('click', click);
      navigation?.removeEventListener('navigate', navigate);
    };
  }, [destination, locale]);
  if (destination) return <PageStory {...owner} credentialMode="session" path={destination} />;
  return (
    <PatternStory {...owner} path={path}>
      <AppShell>{children}</AppShell>
    </PatternStory>
  );
}
