import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { rememberHistoryReturnFocus } from '../shell/history-return-focus';

// Only a same-tab push from a real inventory link can bind the private return.
// Never attach shelf locations, cursors or account identifiers to a shared Copy address.
const visits = new WeakMap<AnyRouter, { viewer: string; key: string }>();

export function openInventoryCopy(router: AnyRouter, viewer: string, event: MouseEvent<HTMLAnchorElement>) {
  if (!rememberHistoryReturnFocus(router, 'library-copies', event, viewer)) return;
  const history = router.history;
  const from = history.location;
  const expected = event.currentTarget.getAttribute('href');
  const stop = history.subscribe(({ action, location }) => {
    stop();
    const key = location.state.__TSR_key;
    if (
      action.type === 'PUSH' &&
      key &&
      location.href === expected &&
      location.state.__TSR_index === from.state.__TSR_index + 1
    )
      visits.set(router, { viewer, key });
  });
}

export function returnToCopies(router: AnyRouter, viewer: string, event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const visit = visits.get(router);
  if (visit?.viewer !== viewer || router.history.location.state.__TSR_key !== visit.key) return;
  event.preventDefault();
  router.history.back();
}
