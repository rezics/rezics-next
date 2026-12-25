import type { EvidencePages } from './paired-page';
import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner } from '../session/browser-state';
import type { Filters, RankingOrder } from './rankings';

export type AnswerChoice = { task: number; left: string; right: string };
export type VersionChoices = {
  history: string[];
  panel: string;
  filters: Filters;
  selected: string[];
  order: RankingOrder;
  anchor: string | undefined;
  task: number;
  answers: Map<string, AnswerChoice>;
  pages: EvidencePages;
};

type Visit = {
  key: string;
  href: string;
  locale: string;
  accountId: string | null;
  revision: number;
  choices: VersionChoices;
  run: string | undefined;
  ranking: string | undefined;
};

// Only coordinates survive a detour. Resolve the IDs against a new authorized read.
const visits = new WeakMap<AnyRouter, Visit>();

export function versionReturn(router: AnyRouter, accountId: string | null) {
  const point = visits.get(router);
  const current = router.history.location;
  if (
    point &&
    point.key === current.state.__TSR_key &&
    point.href === current.href &&
    point.accountId === accountId &&
    point.locale === getLocale() &&
    point.revision === browserSessionOwner.getSnapshot().revision
  )
    return point;
}

export function leaveVersion(
  router: AnyRouter,
  event: MouseEvent<HTMLElement>,
  accountId: string | null,
  choices: VersionChoices,
) {
  const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
  if (
    !anchor ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey ||
    anchor.target ||
    anchor.hasAttribute('download')
  )
    return;
  const href = anchor.getAttribute('href');
  const current = router.history.location;
  const key = current.state.__TSR_key;
  if (!href?.startsWith('/' + getLocale() + '/') || !key || router.state.resolvedLocation?.state.__TSR_key !== key)
    return;
  event.preventDefault();
  const ranking = anchor.closest<HTMLElement>('[data-ranking-key]')?.dataset.rankingKey;
  visits.set(router, {
    key,
    href: current.href,
    accountId,
    locale: getLocale(),
    choices: ranking ? { ...choices, anchor: ranking } : choices,
    ranking,
    revision: browserSessionOwner.getSnapshot().revision,
    run: anchor.closest<HTMLElement>('[data-answer-id]')?.dataset.answerId,
  });
  void router.navigate({ href });
}
