import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { AnonymousSessionContext } from '../../session/query';
import { bookWorkReturn } from './address';
import { withBookCatalogueReturn } from './catalogue-navigation';
import { readSubjectBookAction } from './subject-contents-read';
import { BookReadActionContext, type ReadAction } from './book-read-action-context';

export function BookReadActionProvider({
  subjectId,
  locale,
  workReturn,
  contents,
  openContents,
  children,
}: {
  subjectId: string;
  locale: string;
  workReturn: string | undefined;
  contents: string;
  openContents(): void;
  children: ReactNode;
}) {
  const session = readerSessionSource(useContext(QueryClientContext));
  const generation = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const anonymous = useContext(AnonymousSessionContext);
  const observed = session.read();
  const viewer =
    anonymous || observed?.state === 'signed-out'
      ? null
      : observed?.state === 'signed-in'
        ? (observed.subject ?? undefined)
        : undefined;
  const scope = JSON.stringify([subjectId, locale, viewer, generation, anonymous]);
  const [resolved, setResolved] = useState<{ scope: string; chapter: string | null; resume: boolean }>();
  useEffect(() => {
    if (viewer === undefined) return;
    let controller: AbortController;
    const clear = () => {
      controller.abort();
      setResolved(undefined);
    };
    const read = () => {
      controller = new AbortController();
      const { signal } = controller;
      void readSubjectBookAction({ data: { subjectId, locale: locale as Locale, viewer }, signal }).then(
        (result) => {
          if (!signal.aborted && result) setResolved({ scope, ...result });
        },
        () => {},
      );
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) read();
    };
    read();
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', restore);
    return () => {
      controller.abort();
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', restore);
    };
  }, [subjectId, locale, viewer, scope]);

  let action: ReadAction | null = null;
  if (resolved?.scope === scope) {
    if (resolved.chapter) {
      const origin = bookWorkReturn(workReturn, locale as Locale);
      const href = withBookCatalogueReturn(resolved.chapter, { subjectId, cursor: null });
      action = { href: origin ? `${href}&workReturn=${encodeURIComponent(origin)}` : href, resume: resolved.resume };
    } else {
      action = {
        href: contents,
        resume: false,
        onClick(event) {
          if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openContents();
        },
      };
    }
  }
  return <BookReadActionContext.Provider value={action}>{children}</BookReadActionContext.Provider>;
}
