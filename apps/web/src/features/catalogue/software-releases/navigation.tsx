import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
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
    if (restoreHistoryReturnFocus(router, 'software-releases', host, returnTo, find)) return;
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
  return { list, missing, open, move };
}
