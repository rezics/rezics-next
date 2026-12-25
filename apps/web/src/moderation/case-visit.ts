import { useRouter, type AnyRouter } from '@tanstack/react-router';

type Visit = {
  href: string;
  label: () => string;
  key: string;
  current: () => boolean;
};

// Bind a return only to the case immediately opened here. Cursors and private
// search results never travel in the case URL or browser history state.
const visits = new WeakMap<AnyRouter, Visit>();

export function openCaseVisit(router: AnyRouter, href: string, label: () => string, current: () => boolean) {
  const from = router.history.location;
  visits.delete(router);
  const stop = router.history.subscribe(({ location, action }) => {
    stop();
    const key = location.state.__TSR_key;
    if (
      action.type === 'PUSH' &&
      key &&
      location.href === href &&
      location.state.__TSR_index === from.state.__TSR_index + 1
    )
      visits.set(router, {
        key,
        href: from.href,
        current,
        label,
      });
  });
  void router.navigate({ href }).finally(stop);
}

export function useCaseReturn() {
  const router = useRouter({ warn: false });
  const visit = router && visits.get(router);
  if (!router || !visit) return;
  const matches = () =>
    visits.get(router) === visit &&
    visit.current() &&
    router.history.location.state.__TSR_key === visit.key &&
    router.history.canGoBack();
  if (!matches()) return;
  return {
    href: visit.href,
    label: visit.label(),
    back: () => {
      if (matches()) router.history.back();
    },
  };
}
