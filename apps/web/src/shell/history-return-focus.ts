import { focusWithoutResourcePreview } from '@rezics/ui/resource-preview';
import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { browserSessionOwner } from '../session/browser-state';

type Location = Pick<AnyRouter['state']['location'], 'state' | 'publicHref'>;
type ReturnScope =
  | 'home-navigation'
  | 'browse-by-type'
  | 'encyclopedia'
  | 'catalogue-directory'
  | 'benchmark-versions'
  | 'benchmark-comparison'
  | 'subject-gallery'
  | 'atlas-gallery'
  | 'author-writing'
  | 'game-directories'
  | 'book-relations'
  | 'book-directory'
  | 'series-overview'
  | 'screen-series'
  | 'screen-season'
  | 'platform-overview'
  | 'software-releases'
  | 'platform-copies'
  | 'global-discussions'
  | 'subject-community'
  | 'subject-conversation'
  | 'work-rating-band'
  | 'public-collections'
  | 'products'
  | 'zone-directory'
  | 'my-realms'
  | 'own-drafts'
  | 'staff-accounts'
  | 'staff-tasks'
  | 'published-logs'
  | 'public-credit'
  | 'uploaded-media'
  | 'library-diary'
  | 'library-copies'
  | 'library-shelf'
  | 'library-rail'
  | 'settings-feeds'
  | 'settings-collections'
  | 'settings-records'
  | 'account-activity'
  | 'opening-notices'
  | 'daily-activity'
  | 'library-continue'
  | 'saved-chapters'
  | 'work-audience'
  | 'profile-activity'
  | 'realm-discovery'
  | 'template-gallery'
  | 'home-tabs'
  | 'home-feed';
type Origin = {
  key: string;
  href: string;
  linkKey: string;
  scope: ReturnScope;
  owner: string | undefined;
  viewportTop?: number;
  sessionRevision?: number;
};
type ReturnTarget = (linkKey: string) => HTMLElement | undefined;

const origins = new WeakMap<AnyRouter, Origin>();
// Forward may revisit a public directory without another click. Remember at most its last
// opener for this router and browser session. Saved chapters also recheck the private viewer and cursor
// on each arrival. Other private lists consume their opener on Back.
const publicDirectories = new Set<ReturnScope>([
  'home-navigation',
  'browse-by-type',
  'catalogue-directory',
  'global-discussions',
  'public-collections',
  'products',
  'public-credit',
]);
// A shortcut may lead to another directory whose own opener must survive a separate Back step.
const shortcuts = new Map<ReturnScope, WeakMap<AnyRouter, Origin>>([
  ['home-tabs', new WeakMap()],
  ['library-diary', new WeakMap()],
  ['library-rail', new WeakMap()],
  ['daily-activity', new WeakMap()],
  ['subject-community', new WeakMap()],
  ['subject-conversation', new WeakMap()],
  ['work-rating-band', new WeakMap()],
  ['encyclopedia', new WeakMap()],
  ['benchmark-versions', new WeakMap()],
  ['benchmark-comparison', new WeakMap()],
  ['subject-gallery', new WeakMap()],
  ['atlas-gallery', new WeakMap()],
  ['author-writing', new WeakMap()],
  ['game-directories', new WeakMap()],
  ['book-relations', new WeakMap()],
  ['book-directory', new WeakMap()],
  ['series-overview', new WeakMap()],
  ['screen-series', new WeakMap()],
  ['screen-season', new WeakMap()],
  ['platform-overview', new WeakMap()],
  ['platform-copies', new WeakMap()],
]);
for (const scope of publicDirectories) shortcuts.set(scope, new WeakMap());

const arrivals = new WeakMap<
  AnyRouter,
  { origin: Origin; restore: (page: HTMLElement, owner: string | undefined, resolve?: ReturnTarget) => void }
>();

function matches(origin: Origin, location: Location) {
  return origin.key === location.state.__TSR_key && origin.href === location.publicHref;
}

export function rememberHistoryReturnFocus(
  router: AnyRouter,
  scope: ReturnScope,
  event: MouseEvent<HTMLElement>,
  owner?: string,
  opener?: { link: HTMLAnchorElement; key: string },
) {
  const link = opener?.link ?? event.currentTarget.closest<HTMLAnchorElement>('a[href]');
  if (
    !link ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    (link.target && link.target !== '_self') ||
    link.hasAttribute('download')
  )
    return false;
  return rememberHistoryReturnTarget(router, scope, opener?.key ?? link.dataset.historyReturnKey, owner, link);
}

/** Programmatic navigation can start from a combobox option or a confirmed unread jump. */
export function rememberHistoryReturnTarget(
  router: AnyRouter,
  scope: ReturnScope,
  linkKey: string | undefined,
  owner?: string,
  link?: HTMLElement,
) {
  const current = router.state.resolvedLocation;
  if (!current || !linkKey) return false;
  const history = router.history.location;
  // Home paging writes an entry at the current URL without restarting the route. Its live history key
  // can be newer than the last route loader. The Home caller verifies the exact descriptor before capture.
  const key =
    scope === 'home-feed' || scope === 'home-tabs' || scope === 'home-navigation'
      ? history.state.__TSR_key
      : current.state.__TSR_key;
  if (!key || key !== history.state.__TSR_key || current.publicHref !== history.href) return false;
  const pending = shortcuts.get(scope) ?? origins;
  pending.set(router, {
    // A repeated Back must still override an older explicit session in this Diary URL.
    ...(scope === 'library-diary' && { sessionRevision: browserSessionOwner.getSnapshot().revision }),
    key,
    href: current.publicHref,
    linkKey,
    scope,
    ...((publicDirectories.has(scope) || scope === 'saved-chapters') && {
      sessionRevision: browserSessionOwner.getSnapshot().revision,
    }),
    owner,
    ...(link &&
      (scope === 'home-feed' ||
        scope === 'catalogue-directory' ||
        scope === 'zone-directory' ||
        scope === 'global-discussions' ||
        scope === 'template-gallery' ||
        scope === 'benchmark-versions' ||
        scope === 'benchmark-comparison' ||
        scope === 'subject-gallery' ||
        scope === 'atlas-gallery' ||
        scope === 'author-writing' ||
        scope === 'subject-community' ||
        scope === 'subject-conversation' ||
        scope === 'book-relations' ||
        scope === 'book-directory' ||
        scope === 'series-overview' ||
        scope === 'work-rating-band' ||
        scope === 'staff-tasks' ||
        scope === 'platform-overview' ||
        scope === 'platform-copies' ||
        scope === 'public-collections' ||
        scope === 'products' ||
        scope === 'public-credit' ||
        scope === 'uploaded-media' ||
        scope === 'library-diary' ||
        scope === 'library-copies' ||
        scope === 'library-shelf' ||
        scope === 'account-activity' ||
        scope === 'opening-notices' ||
        scope === 'daily-activity' ||
        scope === 'library-continue' ||
        scope === 'saved-chapters') && {
        viewportTop: link.getBoundingClientRect().top,
      }),
  });
  return true;
}

/** Track deliberate focus changes while a returning page loads its current data. */
export function beginHistoryReturnFocus(router: AnyRouter, location: Location, document: Document) {
  const pending = [origins, ...shortcuts.values()].find((entries) => {
    const entry = entries.get(router);
    return entry && matches(entry, location);
  });
  if (!pending) return;
  const origin = pending.get(router)!;
  if (origin.sessionRevision === undefined) pending.delete(router);
  else if (origin.sessionRevision !== browserSessionOwner.getSnapshot().revision) {
    pending.delete(router);
    return;
  }

  const resting = (node: EventTarget | null) =>
    !node ||
    node === document.body ||
    node === document.documentElement ||
    node === document.getElementById('main-content');
  // Reader preferences and admission can remount the returning subject or saved list.
  // Follow the same destination only until the next input or navigation.
  const remounts =
    origin.scope === 'saved-chapters' ||
    origin.scope === 'library-rail' ||
    origin.scope === 'book-relations' ||
    origin.scope === 'book-directory' ||
    origin.scope === 'series-overview' ||
    origin.scope === 'subject-gallery' ||
    origin.scope === 'work-rating-band' ||
    origin.scope === 'subject-community';
  let restoredLink: HTMLElement | undefined;
  let moved = false;
  const cancel = () => {
    moved = true;
    if (remounts) dispose();
  };
  const focus = (event: FocusEvent) => {
    if (event.target !== restoredLink && !resting(event.target)) cancel();
  };
  document.addEventListener('focusin', focus, true);
  document.addEventListener('keydown', cancel, true);
  document.addEventListener('pointerdown', cancel, true);
  if (origin.viewportTop !== undefined) document.addEventListener('wheel', cancel, { capture: true, passive: true });

  const { owner: originalOwner, linkKey, viewportTop } = origin;
  const arrival = { origin, restore };
  arrivals.set(router, arrival);

  function dispose() {
    restoredLink = undefined;
    if (arrivals.get(router) === arrival) arrivals.delete(router);
    document.removeEventListener('focusin', focus, true);
    document.removeEventListener('keydown', cancel, true);
    document.removeEventListener('pointerdown', cancel, true);
    if (origin.viewportTop !== undefined) document.removeEventListener('wheel', cancel, true);
  }

  function restore(page: HTMLElement, owner: string | undefined, resolve?: ReturnTarget) {
    if (!remounts) dispose();
    if (originalOwner !== owner) return;
    if (origin.sessionRevision !== undefined && origin.sessionRevision !== browserSessionOwner.getSnapshot().revision)
      return;
    if (resolve) {
      const target = resolve(linkKey);
      if (!moved && target && resting(document.activeElement) && !restoredLink?.isConnected) {
        if (remounts) restoredLink = target;
        focusWithoutResourcePreview(target, { preventScroll: true });
        if (viewportTop !== undefined && target === document.activeElement) {
          const delta = target.getBoundingClientRect().top - viewportTop;
          document.defaultView?.scrollBy({ top: delta, behavior: 'instant' });
        }
      }
      return;
    }
    if (moved || !resting(document.activeElement)) return;
    const opener = Array.from(page.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key][href]')).find(
      (link) => link.dataset.historyReturnKey === linkKey,
    );
    if (opener) focusWithoutResourcePreview(opener);
    else page.querySelector<HTMLElement>('[data-history-return-heading]')?.focus();
  }

  return {
    dispose,
    // Realm admission can refresh the same entry before its discussion links mount.
    awaitingRealm(current: Location) {
      return origin.scope === 'realm-discovery' && arrivals.get(router) === arrival && matches(origin, current);
    },
    preservesFocus(current: Location) {
      return matches(origin, current) && (moved || !resting(document.activeElement));
    },
  };
}

export function restoreHistoryReturnFocus(
  router: AnyRouter,
  scope: ReturnScope,
  page: HTMLElement,
  owner?: string,
  resolve?: ReturnTarget,
): boolean {
  const arrival = arrivals.get(router);
  if (arrival?.origin.scope !== scope || !matches(arrival.origin, router.state.location)) return false;
  arrival.restore(page, owner, resolve);
  return true;
}
