import { useRouter, type AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner } from '../session/browser-state';
import {
  rememberHistoryReturnFocus,
  rememberHistoryReturnTarget,
  restoreHistoryReturnFocus,
} from '../shell/history-return-focus';
import type { Selection } from './selection';
import { href, link } from './shared';

type Choices = {
  firstReport?: string | undefined;
  history: string[];
  query: string;
  selected: Selection[];
  indexAnchor: string | undefined;
};
type Scope = 'benchmark-versions' | 'benchmark-comparison';
type Visit = {
  scope: Scope;
  revision: number;
  accountId: string | null;
  locale: string;
  from: string;
  fromKey: string;
  target: string;
  targetKey: string;
  choices: Choices | undefined;
  opener: string;
  cohort: string | undefined;
};
// A citation detour must preserve the directory behind the comparison. Only coordinates survive each visit.
const visits = {
  'benchmark-versions': new WeakMap<AnyRouter, Visit>(),
  'benchmark-comparison': new WeakMap<AnyRouter, Visit>(),
};

export function returnedChoices(router: AnyRouter, accountId: string | null, scope: Scope = 'benchmark-versions') {
  const visit = visits[scope].get(router);
  const current = router.history.location;
  if (
    visit?.accountId === accountId &&
    visit.revision === browserSessionOwner.getSnapshot().revision &&
    visit.locale === getLocale() &&
    current.href === visit.from &&
    current.state.__TSR_key === visit.fromKey
  )
    return { ...visit.choices, opener: visit.opener, scope };
}

export function restoreBenchmarkLink(
  router: AnyRouter,
  accountId: string | null,
  returned: ReturnType<typeof returnedChoices>,
  node: HTMLAnchorElement | null,
) {
  if (!node || !returned || node.dataset.historyReturnKey !== returned.opener) return;
  const owner = accountId ?? undefined;
  if (!restoreHistoryReturnFocus(router, returned.scope, node, owner, () => node)) return;
  // Forward can reopen the score without clicking. Only rearm a freshly admitted, focused row.
  requestAnimationFrame(() => {
    if (
      node.isConnected &&
      node.ownerDocument.activeElement === node &&
      returnedChoices(router, accountId, returned.scope)?.opener === returned.opener
    )
      rememberHistoryReturnTarget(router, returned.scope, returned.opener, owner, node);
  });
}

export function openBenchmark(
  router: AnyRouter,
  event: MouseEvent<HTMLAnchorElement>,
  accountId: string | null,
  choices?: Choices,
) {
  const scope = choices ? 'benchmark-versions' : 'benchmark-comparison';
  const target = event.currentTarget.getAttribute('href');
  const opener = event.currentTarget.dataset.historyReturnKey;
  const cohort = event.currentTarget.dataset.cohort;
  const revision = browserSessionOwner.getSnapshot().revision;
  const from = router.history.location;
  const fromKey = from.state.__TSR_key;
  if (!opener || !target || !fromKey || !rememberHistoryReturnFocus(router, scope, event, accountId ?? undefined))
    return;
  event.preventDefault();
  visits[scope].delete(router);
  const locale = getLocale();
  const stop = router.history.subscribe(({ location, action }) => {
    stop();
    const targetKey = location.state.__TSR_key;
    if (
      action.type === 'PUSH' &&
      location.href === target &&
      targetKey &&
      location.state.__TSR_index === from.state.__TSR_index + 1
    )
      visits[scope].set(router, {
        scope,
        revision,
        accountId,
        locale,
        from: from.href,
        fromKey,
        target,
        targetKey,
        choices,
        opener,
        cohort,
      });
  });
  void router.navigate({ href: target }).finally(stop);
}

export function origin(router: AnyRouter, accountId: string | null) {
  const current = router.history.location;
  for (const entries of Object.values(visits)) {
    const visit = entries.get(router);
    if (
      visit?.accountId === accountId &&
      visit.revision === browserSessionOwner.getSnapshot().revision &&
      visit.locale === getLocale() &&
      current.href === visit.target &&
      current.state.__TSR_key === visit.targetKey
    )
      return visit;
  }
}

export function DirectoryLink({
  accountId,
  reports,
  fallback,
}: {
  accountId: string | null;
  reports: boolean;
  fallback: string | undefined;
}) {
  const router = useRouter();
  const visit = origin(router, accountId);
  return (
    <a
      className={link}
      href={visit?.from ?? fallback ?? href(reports ? { view: 'reports' } : {})}
      onClick={(event) => {
        if (event.defaultPrevented || event.button || event.altKey || event.shiftKey || event.metaKey || event.ctrlKey)
          return;
        event.preventDefault();
        if (visit && router.history.canGoBack()) router.history.back();
        else void router.navigate({ href: event.currentTarget.getAttribute('href')! });
      }}
    >
      ←{' '}
      {visit?.scope === 'benchmark-comparison'
        ? m.benchmark_back_to_comparison()
        : reports
          ? m.benchmark_reports()
          : m.benchmark_title()}
    </a>
  );
}
