import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { ConnectionWindowResume } from '../../pages/subject-connections-window';
import { m } from '../../../paraglide/messages.js';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';

declare module '@tanstack/react-router' {
  interface HistoryState {
    softwareReleaseRow?: { href: string; key?: string; pointer?: boolean };
  }
}

function ordinaryClick(event: MouseEvent<HTMLAnchorElement>) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.metaKey
  );
}

function resting(document: Document) {
  const active = document.activeElement;
  return !active || active === document.body || active === document.documentElement || active.id === 'main-content';
}

export type ReleaseChoice = {
  id: string;
  membership: string;
  file?: { id: string; statement: string; resume: ConnectionWindowResume } | undefined;
};
export type PairVisit = { owner: string; choices: ReleaseChoice[]; focus: number };

// A copied destination has no paired history entry. Its ordinary via link remains usable.
const destinations = new WeakMap<AnyRouter, { key: string; href: string; origin: string }>();

export function usePairVisit(origin: string) {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>, visit: PairVisit) => {
    const link = event.currentTarget;
    const href = link.getAttribute('href');
    if (
      !router ||
      !href ||
      !rememberHistoryReturnFocus(router, 'software-releases', event, origin, {
        link,
        key: JSON.stringify(visit),
      })
    )
      return;
    event.preventDefault();
    void router.navigate({ href }).then(() => {
      const destination = router.history.location;
      const key = destination.state.__TSR_key;
      if (key && destination.href === href) destinations.set(router, { key, href, origin });
    });
  };
}

export function useSoftwareFileReturn() {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (!router || !ordinaryClick(event)) return;
    const destination = destinations.get(router);
    const current = router.history.location;
    if (
      destination &&
      destination.key === current.state.__TSR_key &&
      destination.href === current.href &&
      destination.origin === event.currentTarget.getAttribute('href') &&
      router.history.canGoBack()
    ) {
      event.preventDefault();
      router.history.back();
    }
  };
}

/** The file or notes reader links to the exact release heading, which can mount after navigation. */
export function useReleaseHeadingFocus(origin: string | undefined) {
  const router = useRouter({ warn: false });
  const facts = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const doc = facts.current?.ownerDocument;
    if (!doc || !origin?.endsWith('#subject-heading') || router?.history.location.href !== origin || !resting(doc))
      return;
    doc.getElementById('subject-heading')?.focus({ preventScroll: true });
  }, [origin, router]);
  return facts;
}

/** The Subject reader has already validated via. Keep focus intent local to this visit. */
export function SoftwareHistoryReturn({
  href,
  locale,
  release,
  membership,
}: {
  href: string;
  locale: string;
  release: string;
  membership: string;
}) {
  const router = useRouter({ warn: false });
  return (
    <a
      href={href}
      className="ui-touch-target inline-flex items-center font-medium text-primary underline underline-offset-4"
      onClick={(event) => {
        if (!router || !ordinaryClick(event)) return;
        event.preventDefault();
        const key = release + '/' + membership;
        void router.navigate({
          href,
          state: { softwareReleaseRow: { href, key, pointer: event.detail !== 0 } },
        });
      }}
    >
      {m.software_history_return({}, { locale: locale as never })}
    </a>
  );
}

export function useReleaseHistoryFocus(returnTo: string) {
  const router = useRouter({ warn: false });
  const list = useRef<HTMLDivElement>(null);
  const [pair, setPair] = useState<PairVisit>();
  const [missing, setMissing] = useState(false);
  useLayoutEffect(() => {
    const host = list.current;
    if (!router || !host) return;
    const find = (key: string) => {
      const row = Array.from(host.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]')).find(
        (link) => link.dataset.historyReturnKey === key,
      );
      if (!row) setMissing(true);
      return row ?? host;
    };
    if (
      restoreHistoryReturnFocus(router, 'software-releases', host, returnTo, (key) => {
        if (!key.startsWith('{')) return find(key);
        // Only the in-memory opener created by usePairVisit can supply a pair.
        setPair(JSON.parse(key) as PairVisit);
        return undefined;
      })
    )
      return;
    const saved = router.history.location.state.softwareReleaseRow;
    if (saved?.href !== returnTo) return;
    const target = saved.key ? find(saved.key) : host;
    if (!saved.pointer && (resting(host.ownerDocument) || host.ownerDocument.activeElement === host)) target.focus();
  }, [router, returnTo]);

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (!router || event.detail !== 0 || !rememberHistoryReturnFocus(router, 'software-releases', event, returnTo))
      return;
    event.preventDefault();
    void router.navigate({ href: event.currentTarget.getAttribute('href')! });
  }
  function move(event: MouseEvent<HTMLAnchorElement>) {
    if (!router || event.detail !== 0 || !ordinaryClick(event)) return;
    event.preventDefault();
    const href = event.currentTarget.getAttribute('href')!;
    void router.navigate({ href, state: { softwareReleaseRow: { href: href + '#software-releases' } } });
  }
  return { list, missing, open, move, pair };
}
