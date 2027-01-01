import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { browserSessionOwner, type BrowserSessionOwnerSnapshot } from '../../session/browser-state';
import { rememberHistoryReturnFocus } from '../../shell/history-return-focus';
import type { OwnDraftCoordinates, OwnDraftIdentity } from './model';

type DraftReturn = {
  accountId: string;
  authnEpoch: number;
  coordinates: OwnDraftCoordinates;
  searchOrigin?: OwnDraftCoordinates | undefined;
  postId: string;
  query: string;
};

// Only the current browser session can recover a single finder. Never put private terms in history state.
const returns = new WeakMap<
  BrowserSessionOwnerSnapshot,
  DraftReturn & { router: AnyRouter; key: string; href: string }
>();

export function openDraftStudio(router: AnyRouter, event: MouseEvent<HTMLAnchorElement>, origin: DraftReturn) {
  const owner = browserSessionOwner.getSnapshot();
  const { state, href } = router.history.location;
  const key = state.__TSR_key;
  if (
    !owner.client ||
    !key ||
    !rememberHistoryReturnFocus(router, 'own-drafts', event, String(owner.revision), {
      link: event.currentTarget,
      key: 'studio',
    })
  )
    return;
  returns.set(owner, { ...origin, router, key, href });
  event.preventDefault();
  void router.navigate({ href: event.currentTarget.getAttribute('href')! });
}

export function takeStudioReturn(router: AnyRouter, identity: OwnDraftIdentity): DraftReturn | undefined {
  const owner = browserSessionOwner.getSnapshot();
  const origin = returns.get(owner);
  if (!origin || origin.router !== router) return;
  returns.delete(owner);
  const { state, href } = router.history.location;
  if (
    origin.key === state.__TSR_key &&
    origin.href === href &&
    origin.accountId === identity.accountId &&
    (identity.authnEpoch === null || origin.authnEpoch === identity.authnEpoch)
  )
    return origin;
}
