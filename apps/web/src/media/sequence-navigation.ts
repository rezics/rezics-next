import type { AnyRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';

const turns = new WeakMap<AnyRouter, { href: string; from: string }>();

/** Only the exact link chosen from the mounted sequence may keep the committed reading visible. */
export function continuingSequence(router: AnyRouter, href: string) {
  const turn = turns.get(router);
  return turn?.href === href && router.state.resolvedLocation?.publicHref === turn.from;
}

export function selectSequenceLink(router: AnyRouter, event: MouseEvent<HTMLAnchorElement>, onSelect: () => void) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
    return;
  const href = event.currentTarget.getAttribute('href');
  const from = router.state.resolvedLocation?.publicHref;
  if (!href || !from || !href.startsWith('/') || href.startsWith('//')) return;
  event.preventDefault();
  if (href === router.state.location.publicHref) return;
  onSelect();
  const turn = { href, from };
  turns.set(router, turn);
  void router.navigate({ href, resetScroll: false, hashScrollIntoView: false }).finally(() => {
    // Navigation can finish one frame before the new route commits.
    requestAnimationFrame(() => {
      if (turns.get(router) === turn) turns.delete(router);
    });
  });
}
