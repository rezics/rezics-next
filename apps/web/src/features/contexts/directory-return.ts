import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { detailHref } from './model';
import type { ContextAdmission } from './lifetime';

export type DirectoryScope = { key: object; version: string };
export function directoryScopeFor(admission: ContextAdmission): DirectoryScope {
  return { key: admission.query, version: `${admission.updates}:${admission.updatedAt}` };
}

type Origin = {
  version: string;
  key: string;
  index: number;
  directory: string;
  detail: string;
  keyboard: boolean;
};

// Keep only the latest coordinates in memory. The detail entry gets just the originating history key.
const origins = new WeakMap<object, Origin>();

export function ordinaryContextClick(event: MouseEvent<HTMLElement>, link: HTMLAnchorElement) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    (!link.target || link.target === '_self') &&
    !link.hasAttribute('download')
  );
}

export function openDirectoryContext(
  event: MouseEvent<HTMLElement>,
  router: AnyRouter,
  scope: DirectoryScope,
  directory: string,
  locale: string,
  id: string,
) {
  const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[data-content-item-link]');
  const detail = detailHref(locale, id);
  if (!link || !ordinaryContextClick(event, link) || link.getAttribute('href') !== detail) return;
  const current = router.state.resolvedLocation;
  const history = router.history.location;
  const key = current?.state.__TSR_key;
  if (!current || !key || key !== history.state.__TSR_key || current.publicHref !== history.href) return;
  event.preventDefault();
  origins.set(scope.key, {
    version: scope.version,
    key,
    index: current.state.__TSR_index,
    directory,
    detail,
    keyboard: event.detail === 0,
  });
  void router.navigate({
    to: '/my/contexts/$id',
    params: { id },
    state: (previous) => ({ ...previous, contextDirectoryOrigin: key }),
  });
}

function matchesDetail(router: AnyRouter, origin: Origin) {
  const { href, state } = router.history.location;
  return (
    href === origin.detail &&
    state.__TSR_index === origin.index + 1 &&
    'contextDirectoryOrigin' in state &&
    state.contextDirectoryOrigin === origin.key
  );
}

export function directoryReturn(router: AnyRouter, scope: DirectoryScope, detail: string, live: () => boolean) {
  const origin = origins.get(scope.key);
  if (!origin || origin.version !== scope.version || origin.detail !== detail || !matchesDetail(router, origin)) return;
  return {
    href: origin.directory,
    onClick(event: MouseEvent<HTMLAnchorElement>) {
      if (!live() || origins.get(scope.key) !== origin || !matchesDetail(router, origin)) {
        event.preventDefault();
        return;
      }
      if (!ordinaryContextClick(event, event.currentTarget) || !router.history.canGoBack()) return;
      event.preventDefault();
      origin.keyboard = event.detail === 0;
      router.history.back();
    },
  };
}

export function restoreDirectoryRow(
  router: AnyRouter,
  scope: DirectoryScope,
  directory: string,
  heading: HTMLElement,
) {
  const origin = origins.get(scope.key);
  if (
    !origin ||
    origin.version !== scope.version ||
    origin.directory !== directory ||
    origin.key !== router.history.location.state.__TSR_key
  )
    return;
  origins.delete(scope.key);
  const document = heading.ownerDocument;
  const active = document.activeElement;
  if (!origin.keyboard || (active && active !== document.body && active !== document.getElementById('main-content')))
    return;
  const rows = heading.closest('article')?.querySelectorAll<HTMLAnchorElement>('a[data-content-item-link]');
  const row = Array.from(rows ?? []).find((link) => link.getAttribute('href') === origin.detail);
  (row ?? heading).focus();
}
