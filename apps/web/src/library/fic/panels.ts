import type { FicDraft } from '@rezics/operations/fic';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { ficQuery, type FicStart } from './address';
import type { ReadingMatches } from './discovery';

export type Section = 'today' | 'shelf' | 'find' | 'friends' | 'year';
type Panel =
  | { kind: 'item'; id: string; notes?: ReadingMatches | undefined }
  | { kind: 'post'; id: string; version?: string | undefined; posted?: boolean }
  | { kind: 'new'; seed: Partial<FicDraft> }
  | { kind: 'ask' }
  | { kind: 'transfer' };
type View = { entry: FicStart; section: Section; panel: Panel | undefined; saved?: boolean };
type Step = {
  view: View;
  trigger: WeakRef<HTMLElement> | null;
  destination: string | undefined;
  scroll: number;
  previous: string | undefined;
  root: boolean;
};

// Address the visible conversation. Leaving it must not keep an unrelated Post in the address bar.
function publicQuery({ entry, section, panel }: View) {
  if (panel?.kind === 'post') return ficQuery({ post: panel.id });
  if (panel?.kind === 'transfer' || panel?.kind === 'ask') return ficQuery({ task: panel.kind });
  if (!panel && ((section === 'find' && (entry.subject || entry.character)) || (section === 'friends' && entry.realm)))
    return ficQuery(entry);
  return ficQuery({});
}

/** A fresh authority read can replace the original button. Restore only that exact occurrence. */
function restore(before: Step, root: HTMLElement) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const observer = new MutationObserver(focus);
  function focus() {
    const trigger = before.trigger?.deref();
    const target =
      trigger?.isConnected && !trigger.closest('[hidden]')
        ? trigger
        : before.destination
          ? root.querySelector<HTMLElement>('[data-fic-return="' + CSS.escape(before.destination) + '"]')
          : null;
    if (!target && before.destination) return;
    cancel();
    window.scrollTo({ top: before.scroll, behavior: 'instant' });
    (target ?? root).focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }
  const frame = requestAnimationFrame(() => {
    root.focus({ preventScroll: true });
    window.scrollTo({ top: before.scroll, behavior: 'instant' });
    for (const event of ['keydown', 'pointerdown', 'wheel', 'focusin'])
      document.addEventListener(event, cancel, { capture: true, signal: controller.signal });
    observer.observe(root, { childList: true, subtree: true });
    focus();
  });
  const timer = window.setTimeout(cancel, 10000);
  controller.signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    observer.disconnect();
  });
  return cancel;
}

/** Browser history state stores only a random handle. Reread private items and posts after every return.
 * An unknown handle (reload, changed reader, evicted hop) starts at the public entry. */
export function useFicPanels(start: FicStart) {
  const router = useRouter();
  const location = useLocation();
  const initial: View = {
    entry: start,
    section:
      start.subject || start.character
        ? 'find'
        : start.realm || start.post || start.task === 'ask'
          ? 'friends'
          : start.task
            ? 'shelf'
            : 'today',
    panel: start.post ? { kind: 'post', id: start.post } : start.task ? { kind: start.task } : undefined,
  };
  const [steps] = useState(() => new Map<string, Step>());
  const [versions] = useState(() => new Map<string, string>());
  const key = (location.state as { ficView?: unknown }).ficView;
  const candidate = typeof key === 'string' ? steps.get(key) : undefined;
  const token =
    typeof key === 'string' && candidate && publicQuery(candidate.view) === ficQuery(start) ? key : undefined;
  const step = token ? steps.get(token) : undefined;
  const current = step?.view ?? initial;
  const conversation = current.panel?.kind === 'post' ? current.panel : undefined;
  const position = conversation && (token ?? conversation.id);
  const panelTop = useRef<HTMLDivElement>(null);
  const base = useRef<HTMLDivElement>(null);
  const previous = useRef<Step | undefined>(undefined);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = step;
    const destination = panelTop.current ?? base.current;
    if (destination && before && before.previous === token) return restore(before, destination);
    if (step) {
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: 'start' });
    }
  }, [step, token]);
  function visit(view: View, replace = false) {
    const key = crypto.randomUUID();
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const link =
      replace && step
        ? { ...step, view }
        : {
            view,
            trigger: trigger ? new WeakRef(trigger) : null,
            destination: trigger?.dataset.ficReturn,
            scroll: window.scrollY,
            previous: token,
            root: replace,
          };
    steps.set(key, link);
    if (steps.size > 24) steps.delete(steps.keys().next().value!);
    const location = router.history.location;
    const state = { ...location.state, ficView: key };
    const href = new URL(location.href, window.location.origin).pathname + '?' + publicQuery(view);
    if (replace) router.history.replace(href, state);
    else router.history.push(href, state);
  }
  function close() {
    if (step && !step.root && (!step.previous || steps.has(step.previous))) router.history.back();
    else visit({ ...current, panel: undefined }, true);
  }
  return {
    ...current,
    version: position ? (versions.get(position) ?? conversation?.version) : undefined,
    rememberVersion(id: string) {
      if (!position) return;
      versions.set(position, id);
      if (versions.size > 24) versions.delete(versions.keys().next().value!);
    },
    base,
    panelTop,
    close,
    group: (realm?: string) => visit({ entry: realm ? { realm } : {}, section: 'friends', panel: undefined }),
    select: (section: Section) => visit({ entry: current.entry, section, panel: undefined }),
    savedShelf: () => visit({ entry: current.entry, section: 'shelf', saved: true, panel: undefined }),
    present: (panel: Panel, replace = false) => visit({ ...current, panel }, replace),
  };
}
