import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';

const turns = new WeakMap<AnyRouter, { href: string; from: string; source: string }>();

/** Only the exact link chosen from the mounted sequence may keep the committed reading visible. */
export function continuingSequence(router: AnyRouter, href: string) {
  const turn = turns.get(router);
  return turn?.href === href && router.state.resolvedLocation?.publicHref === turn.from;
}

/** An episode turn replaces its own decoder. Ordinary browsing may keep a floating player. */
export function replacingSequencePlayback(router: AnyRouter, href: string) {
  const turn = turns.get(router);
  return turn?.source === href && turn.href === router.state.location.publicHref;
}

export function selectSequenceLink(router: AnyRouter, event: MouseEvent<HTMLAnchorElement>, current: boolean) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
    return;
  const previous = router.state.resolvedLocation;
  const from = previous?.publicHref;
  const href = current ? from : event.currentTarget.getAttribute('href');
  if (!previous || !href || !from || !href.startsWith('/') || href.startsWith('//')) return;
  event.preventDefault();
  if (href === router.state.location.publicHref) return;
  const turn = { href, from, source: previous.href };
  turns.set(router, turn);
  void router.navigate({ href, replace: current, resetScroll: false, hashScrollIntoView: false }).finally(() => {
    // Navigation can finish one frame before the new route commits.
    requestAnimationFrame(() => {
      if (turns.get(router) === turn) turns.delete(router);
    });
  });
}
