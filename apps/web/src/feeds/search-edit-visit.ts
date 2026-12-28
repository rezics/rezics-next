import type { AnyRouter } from '@tanstack/react-router';
import { isGeneralSearchPath } from '../search/search-address';
import type { SearchFeed } from './search-query';

// Carry the edit through Search refinements only. No private feed identifier enters shared links or history.
const edits = new WeakMap<AnyRouter, { session: object; feed: SearchFeed }>();

export function editSearchFeed(router: AnyRouter, session: object, feed: SearchFeed, href: string) {
  const edit = { session, feed };
  edits.set(router, edit);
  const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    if (edits.get(router) === edit && isGeneralSearchPath(toLocation.pathname)) return;
    if (edits.get(router) === edit) edits.delete(router);
    stop();
  });
  void router.navigate({ href });
}

export function pendingSearchEdit(router: AnyRouter | undefined, feedSession: object | undefined) {
  const pendingEdit = router && edits.get(router);
  return pendingEdit && pendingEdit.session === feedSession ? pendingEdit.feed : undefined;
}
