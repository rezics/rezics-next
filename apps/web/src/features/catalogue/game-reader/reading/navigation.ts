import { createContext, useContext, useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { subjectHref, subjectUrlForView } from '../../../../subject/subject-href';
import type { Item, OverviewValue } from '../../../pages/overview-context';
import { relationTargetHref } from '../../../pages/edition-work';
import { contextHref } from '../../../pages/context-navigation';
import { subjectVisitReturn, withSubjectVisitReturn } from '../../../pages/subject-visit-navigation';
import { gameItemFragment, gameItemReturn, type GameItemAddress } from '../../game-content-visit';
import { candidateContext } from '../../candidate-context';

export function gameOrigin(
  work: { id: string; label: string; context: string },
  locale: string,
  realm?: string,
  current?: string,
  contents = false,
) {
  const base = subjectHref(work, locale);
  const fallback = contextHref(contents ? subjectUrlForView(base, 'contents') : base.href, realm);
  const path = subjectVisitReturn(current, locale);
  const url = new URL(path ?? fallback, 'https://rezics.invalid');
  if (!url.pathname.includes('/subjects/' + work.id + '/')) return fallback;
  if (!realm && work.context !== candidateContext) url.searchParams.set('context', work.context);
  return url.pathname + url.search;
}

export function gameVisit(href: string, origin: string, locale: string, realm?: string, row?: GameItemAddress) {
  if (!/^\/[^/]+\/subjects\//u.test(href)) return href;
  const target = contextHref(href, realm);
  const source = origin + (row ? gameItemFragment(row) : '');
  if (subjectVisitReturn(source, locale)) return withSubjectVisitReturn(target, source, locale);
  const url = new URL(origin, 'https://rezics.invalid');
  url.searchParams.delete('via');
  return withSubjectVisitReturn(target, url.pathname + url.search + (row ? gameItemFragment(row) : ''), locale);
}

export function gameReturnAt(href: string | undefined) {
  return href ? gameItemReturn(new URL(href, 'https://rezics.invalid').hash) : undefined;
}

/** Focus only the reread slot, after its disclosure and page are mounted. */
export function useGameReturnFocus<T extends HTMLElement = HTMLAnchorElement>(returning: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const anchor = ref.current;
    if (!returning || !anchor) return;
    const details = anchor.closest('details');
    if (details) details.open = true;
    anchor.focus({ preventScroll: true });
    anchor.scrollIntoView?.({ block: 'center' });
  }, [returning]);
  return ref;
}

// The ordinary arc list carries its own stream cursor in the URL. Keep the independent add-on
// window in the game return fragment while the visitor follows an arc.
export const GameAddonCursor = createContext<string | undefined>(undefined);

export function useGameArcVisit(
  items: Item[] | undefined,
  anchor: string,
  value: OverviewValue,
  origin: string | undefined,
) {
  const cursor = useContext(GameAddonCursor);
  const returning = items && gameReturnAt(value.currentHref);
  const restored =
    returning?.group === 'arc' &&
    items?.find((item) => item.id === returning.holder && item.statement === returning.statement);
  const restoreId = restored ? anchor + '-' + restored.statement : undefined;
  useLayoutEffect(() => {
    if (!restoreId) return;
    const link = document.getElementById(restoreId)?.querySelector<HTMLAnchorElement>('a[href]');
    link?.focus({ preventScroll: true });
    link?.scrollIntoView?.({ block: 'start' });
  }, [restoreId]);

  if (!items || !origin) return;
  return (item: Item) => {
    if (!item.statement || item.gated) return;
    const destination =
      item.href ?? relationTargetHref({ id: item.id, label: item.label.text }, value.locale, value.context);
    return {
      rowId: anchor + '-' + item.statement,
      href: gameVisit(destination, origin, value.locale, value.realm, {
        group: 'arc',
        holder: item.id,
        statement: item.statement,
        ...(cursor && { cursor }),
      }),
    };
  };
}

/** Stay in the mounted reader so a jump does not restart a paged list or open a different tab. */
export function jumpWithinGame(event: MouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const link = event.currentTarget;
  const target = link.ownerDocument.getElementById(link.hash.slice(1));
  if (!target) return;
  event.preventDefault();
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'start' });
}
