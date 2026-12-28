import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import type { Locale } from '../../../paraglide/runtime.js';
import { browserSessionOwner } from '../../../session/browser-state';
import { comparisonLimit } from '../literary-reader/edition-filter-visit';
import { citationId } from './address';

declare module '@tanstack/react-router' {
  interface HistoryState {
    citationVisit?: string;
  }
}

type Visit = { token: string; ids: string[]; locale: Locale; revision: number };

// Only a one-use handle goes into history. A copied link or a new tab starts an empty bibliography.
const pending = new WeakMap<AnyRouter, Visit>();

export function citeComparedEditions(router: AnyRouter, locale: Locale, ids: string[]) {
  if (
    ids.length < 2 ||
    ids.length > comparisonLimit ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => citationId.test(id))
  )
    return;
  const token = crypto.randomUUID();
  pending.set(router, { token, ids, locale, revision: browserSessionOwner.getSnapshot().revision });
  void router.navigate({ href: `/${locale}/cite`, state: { citationVisit: token } });
}

export function useEditionArrival(locale: Locale) {
  const router = useRouter({ warn: false });
  const [arrival] = useState(() => {
    if (!router) return;
    const visit = pending.get(router);
    if (
      visit &&
      visit.token === router.history.location.state.citationVisit &&
      visit.locale === locale &&
      visit.revision === browserSessionOwner.getSnapshot().revision
    )
      return visit;
  });
  useEffect(() => {
    if (router && pending.get(router) === arrival) pending.delete(router);
  }, [arrival, router]);
  return arrival?.ids;
}
