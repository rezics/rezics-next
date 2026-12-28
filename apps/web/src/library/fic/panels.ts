import type { FicDraft } from '@rezics/operations/fic';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import type { FicStart } from './address';

export type Section = 'today' | 'shelf' | 'find' | 'friends' | 'year';
type Panel =
  | { kind: 'item'; id: string }
  | { kind: 'post'; id: string; version?: string | undefined }
  | { kind: 'new'; seed: Partial<FicDraft> }
  | { kind: 'transfer' };
type View = { section: Section; panel: Panel | undefined; saved?: boolean };
type Step = {
  view: View;
  trigger: WeakRef<HTMLElement> | null;
  scroll: number;
  previous: string | undefined;
  root: boolean;
};

/** Browser history stores only a random handle. Reread private items and posts after every return.
 * An unknown handle (reload, changed reader, evicted hop) starts at the public entry. */
export function useFicPanels(start: FicStart) {
  const router = useRouter();
  const location = useLocation();
  const [initial] = useState<View>(() => ({
    section:
      start.subject || start.character
        ? 'find'
        : start.realm || start.post
          ? 'friends'
          : start.task
            ? 'shelf'
            : 'today',
    panel: start.post ? { kind: 'post', id: start.post } : start.task ? { kind: 'transfer' } : undefined,
  }));
  const [steps] = useState(() => new Map<string, Step>());
  const key = (location.state as { ficView?: unknown }).ficView;
  const token = typeof key === 'string' && steps.has(key) ? key : undefined;
  const step = token ? steps.get(token) : undefined;
  const current = step?.view ?? initial;
  const panelTop = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const previous = useRef<Step | undefined>(undefined);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = step;
    if (before && before.previous === token) {
      const frame = requestAnimationFrame(() => {
        window.scrollTo({ top: before.scroll, behavior: 'instant' });
        const trigger = before.trigger?.deref();
        if (trigger?.isConnected && !trigger.closest('[hidden]')) trigger.focus({ preventScroll: true });
        else (panelTop.current ?? base.current)?.focus({ preventScroll: true });
      });
      return () => cancelAnimationFrame(frame);
    }
    if (step) {
      const destination = panelTop.current ?? base.current;
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: 'start' });
    }
  }, [step, token]);
  function visit(view: View, replace = false) {
    const key = crypto.randomUUID();
    const link =
      replace && step
        ? { ...step, view }
        : {
            view,
            trigger: document.activeElement instanceof HTMLElement ? new WeakRef(document.activeElement) : null,
            scroll: window.scrollY,
            previous: token,
            root: replace,
          };
    steps.set(key, link);
    if (steps.size > 24) steps.delete(steps.keys().next().value!);
    const current = router.history.location;
    const state = { ...current.state, ficView: key };
    if (replace) router.history.replace(current.href, state);
    else router.history.push(current.href, state);
  }
  function close() {
    if (step && !step.root && (!step.previous || steps.has(step.previous))) router.history.back();
    else visit({ ...current, panel: undefined }, true);
  }
  return {
    ...current,
    base,
    panelTop,
    close,
    select: (section: Section) => visit({ section, panel: undefined }),
    savedShelf: () => visit({ section: 'shelf', saved: true, panel: undefined }),
    present: (panel: Panel, replace = false) => visit({ ...current, panel }, replace),
  };
}
