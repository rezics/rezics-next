import { useLocation } from '@tanstack/react-router';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { subjectVisitReturn } from './subject-visit-navigation';

export function subjectReviewRequested(href: string, id: string, locale: string): boolean {
  return href?.endsWith('#candidate-review') && href.startsWith(`/${locale}/subjects/${id}/`);
}

/** Only the Global Details reader owns this fragment. Keep the public Sources handoff through sign-in. */
export function subjectReviewArrival(href: string, id: string, locale: string) {
  if (!subjectReviewRequested(href, id, locale)) return;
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
  const initialProperty = field && field.length <= 256 ? field : undefined;
  if (initialProperty) target.set('candidateField', initialProperty);
  const via = subjectVisitReturn(params.get('via'), locale);
  const sourceReturn = via === url.pathname.replace(/\/details$/, '/sources#subject-sources-heading') ? via : undefined;
  let correction: string | undefined;
  if (sourceReturn) {
    target.set('via', sourceReturn);
    const statement = params.get('sourceStatement');
    if (initialProperty && statement && /^[0-9a-f-]{36}$/i.test(statement)) {
      target.set('sourceStatement', statement);
      const edit = new URLSearchParams({ property: initialProperty, statement, returnTo: 'sources' });
      correction = `${url.pathname.replace(/\/details$/, '/edit')}?${edit}`;
    }
  }
  return {
    href: `${url.pathname}${target.size ? `?${target}` : ''}${url.hash}`,
    initialProperty,
    sourceReturn,
    correction,
  };
}

/** Keep the one-shot intent outside the keyed reader. A new session alone must never reclaim focus. */
export function useSubjectReviewArrival(id: string, locale: string) {
  const { publicHref, state } = useLocation();
  const arrival = useMemo(() => subjectReviewArrival(publicHref, id, locale), [publicHref, id, locale]);
  const visit = arrival && JSON.stringify([state.__TSR_key, arrival.href]);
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
  return arrival ? { ...arrival, setControl } : undefined;
}
