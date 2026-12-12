import { useRouter, type AnyRouter, type RouterHistory } from '@tanstack/react-router';
import { useLayoutEffect } from 'react';
import { isLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { ordinaryContextClick, type DirectoryScope } from './directory-return';
import { detailHref } from './model';
import { ContextReturnLink } from './return-link';

type Origin = {
  version: string;
  detail: string;
  detailKey: string;
  subject: string;
  reviewKey: string;
  keyboard: boolean;
  confirmed?: boolean;
};

// A single pair of actual history entries. No chooser data or directory coordinates travel with the review.
const origins = new WeakMap<object, Origin>();

export function openSubjectReview(
  router: AnyRouter,
  scope: DirectoryScope | undefined,
  detail: string,
  subject: string,
  review: string,
  keyboard: boolean,
) {
  const history: RouterHistory = router.history;
  const from = history.location;
  const detailKey = from.state.__TSR_key;
  if (!scope || !detailKey) return router.navigate({ href: review });
  if (router.state.resolvedLocation?.state.__TSR_key !== detailKey || from.href.split(/[?#]/, 1)[0] !== detail) return;
  if (from.href !== detail) return router.navigate({ href: review });

  origins.delete(scope.key);
  const stop = history.subscribe(({ location, action }) => {
    stop();
    const reviewKey = location.state.__TSR_key;
    if (
      action.type === 'PUSH' &&
      reviewKey &&
      location.href === review &&
      location.state.__TSR_index === from.state.__TSR_index + 1
    )
      origins.set(scope.key, { version: scope.version, detail, detailKey, subject, reviewKey, keyboard });
  });
  return router.navigate({ href: review }).finally(stop);
}

/** Render inside the current, successfully read editorial Context only. */
export function ContextSubjectReturn({
  scope,
  locale,
  context,
  subject,
  live,
}: {
  scope: DirectoryScope;
  locale: string;
  context: string;
  subject: string;
  live: () => boolean;
}) {
  const router = useRouter({ warn: false });
  const origin = origins.get(scope.key);
  const href = detailHref(locale, context);
  const paired =
    origin &&
    origin.version === scope.version &&
    origin.detail === href &&
    origin.subject === subject &&
    origin.reviewKey === router?.history.location.state.__TSR_key;
  useLayoutEffect(() => {
    if (!router || !paired || !origin) return;
    // Only a mounted, admitted review can confirm the direct return, including browser Back.
    return router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      if (origins.get(scope.key) !== origin || toLocation.state.__TSR_key === origin.reviewKey) return;
      if (
        live() &&
        fromLocation?.state.__TSR_key === origin.reviewKey &&
        toLocation.state.__TSR_key === origin.detailKey &&
        toLocation.publicHref === href
      )
        origin.confirmed = true;
      else origins.delete(scope.key);
    });
  }, [router, paired, origin, scope.key, live, href]);
  if (!router || !paired || !origin || !isLocale(locale)) return null;
  return (
    <ContextReturnLink
      locale={locale}
      back={{
        href,
        label: m.rwctxsubject_return({}, { locale }),
        onClick(event) {
          if (
            !live() ||
            origins.get(scope.key) !== origin ||
            origin.reviewKey !== router.history.location.state.__TSR_key
          ) {
            event.preventDefault();
            return;
          }
          if (!ordinaryContextClick(event, event.currentTarget) || !router.history.canGoBack()) return;
          event.preventDefault();
          origin.keyboard = event.detail === 0;
          router.history.back();
        },
      }}
    />
  );
}

export function restoreSubjectChooser(
  router: AnyRouter,
  scope: DirectoryScope,
  detail: string,
  section: HTMLElement | null,
) {
  const origin = origins.get(scope.key);
  if (
    !origin ||
    origin.version !== scope.version ||
    origin.detail !== detail ||
    origin.detailKey !== router.history.location.state.__TSR_key
  )
    return;
  origins.delete(scope.key);
  if (!section || router.history.location.href !== detail) return;
  const document = section.ownerDocument;
  const active = document.activeElement;
  if (origin.keyboard && (!active || active === document.body || active === document.getElementById('main-content')))
    section.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
  return origin.confirmed ? origin.subject : undefined;
}
