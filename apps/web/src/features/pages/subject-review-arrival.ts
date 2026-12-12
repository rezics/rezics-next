import { useLocation } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { subjectVisitReturn } from './subject-visit-navigation';

/** Only the Global Details reader owns this fragment. Keep the public Sources handoff through sign-in. */
export function subjectReviewArrival(href: string, id: string, locale: string): string | undefined {
  if (!href?.endsWith('#candidate-review') || !href.startsWith(`/${locale}/subjects/${id}/`)) return;
  const url = new URL(href, 'https://rezics.invalid');
  const parts = url.pathname.split('/');
  const params = url.searchParams;
  if (
    parts.length !== 6 ||
    parts[1] !== locale ||
    parts[2] !== 'subjects' ||
    parts[3] !== id ||
    !parts[4] ||
    parts[5] !== 'details' ||
    url.hash !== '#candidate-review' ||
    params.has('realm') ||
    params.has('board')
  )
    return;
  const target = new URLSearchParams();
  const field = params.get('candidateField');
  if (field && field.length <= 256) target.set('candidateField', field);
  const via = subjectVisitReturn(params.get('via'), locale);
  if (via === url.pathname.replace(/\/details$/, '/sources#subject-sources-heading')) {
    target.set('via', via);
    const statement = params.get('sourceStatement');
    if (target.has('candidateField') && statement && /^[0-9a-f-]{36}$/i.test(statement))
      target.set('sourceStatement', statement);
  }
  return `${url.pathname}${target.size ? `?${target}` : ''}${url.hash}`;
}

/** Keep the one-shot intent outside the keyed reader. A new session alone must never reclaim focus. */
export function useSubjectReviewArrival(id: string, locale: string) {
  const location = useLocation();
  const href = subjectReviewArrival(location.publicHref, id, locale);
  const visit = href && JSON.stringify([location.state.__TSR_key, href]);
  const finished = useRef<string | undefined>(undefined);
  const [control, setControl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!visit) {
      finished.current = undefined;
      return;
    }
    if (finished.current === visit) return;
    const owner = control?.ownerDocument ?? document;
    const view = owner.defaultView;
    if (!view) return;
    const active = owner.activeElement;
    if (active && active !== owner.body && active !== owner.documentElement && active !== control) {
      finished.current = visit;
      return;
    }
    let frame: number | undefined;
    const events = ['focusin', 'keydown', 'pointerdown', 'touchstart', 'wheel'] as const;
    function dispose() {
      if (frame !== undefined) view?.cancelAnimationFrame(frame);
      for (const event of events) owner.removeEventListener(event, cancel, true);
      view?.removeEventListener('blur', cancel);
    }
    function cancel() {
      finished.current = visit;
      dispose();
    }
    for (const event of events) owner.addEventListener(event, cancel, { capture: true, passive: true });
    view.addEventListener('blur', cancel);
    if (control)
      frame = view.requestAnimationFrame(() => {
        cancel();
        if (!control.isConnected || control.closest('[inert], [hidden]')) return;
        for (let parent = control.parentElement; parent; parent = parent.parentElement)
          if (parent.tagName === 'DETAILS') (parent as HTMLDetailsElement).open = true;
        control.focus({ preventScroll: true });
        control.scrollIntoView?.({ block: 'center', inline: 'nearest' });
      });
    return dispose;
  }, [control, visit]);
  return href ? { href, setControl } : undefined;
}
