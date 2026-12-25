import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';

export function useOpeningNavigation(owner: string, current: () => boolean, remember: (id: string) => void) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const page = root.current;
    if (!router || !page || !current()) return;
    restoreHistoryReturnFocus(router, 'author-writing', page, owner, (key) => {
      const links = Array.from(page.querySelectorAll<HTMLAnchorElement>('a[href]'));
      // The public count may have disappeared. Only the same opening is a valid fallback.
      return (
        links.find((link) => link.dataset.historyReturnKey === key) ??
        links.find((link) => link.dataset.contentItemLink === key.replace(/^replies-/, '')) ??
        page.querySelector<HTMLElement>('[data-history-return-heading]') ??
        undefined
      );
    });
  });
  function guard(event: MouseEvent<HTMLElement>) {
    if (!current()) event.preventDefault();
  }
  function visit(event: MouseEvent<HTMLElement>) {
    guard(event);
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    const key = link?.dataset.historyReturnKey ?? link?.dataset.contentItemLink;
    if (!router || !link || !key || !rememberHistoryReturnFocus(router, 'author-writing', event, owner, { link, key }))
      return;
    remember(key.replace(/^replies-/, ''));
    event.preventDefault();
    void router.navigate({ href: link.getAttribute('href')! });
  }
  return { root, guard, visit };
}
