import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { AnonymousSessionContext } from '../../session/query';
import { readingHref } from './reading-destination';
import { useChapterEntry } from './reading-link';
import { readSubjectBookAction } from './subject-contents-read';
import type { SubjectBookAction } from './subject-contents-model';
import { BookReadActionContext, type ReadAction } from './book-read-action-context';

/** Only mount for the current Subject or an edition the reader explicitly selected. */
export function useSubjectBookAction(subjectId: string, locale: string, options?: { includeEstimates: true }) {
  const includeEstimates = options?.includeEstimates;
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
  const scope = JSON.stringify([subjectId, locale, viewer, generation, anonymous, includeEstimates]);
  const [resolved, setResolved] = useState<{
    scope: string;
    result: SubjectBookAction | null;
  }>();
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
      const data = {
        subjectId,
        locale: locale as Locale,
        viewer,
        ...(includeEstimates && { includeEstimates: true as const }),
      };
      void readSubjectBookAction({ data, signal }).then(
        (result) => {
          if (!signal.aborted) setResolved({ scope, result });
        },
        () => {
          if (!signal.aborted) setResolved({ scope, result: null });
        },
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
  }, [subjectId, locale, viewer, scope, includeEstimates]);

  if (viewer === undefined && observed?.state === 'unavailable') return null;
  return resolved?.scope === scope ? resolved.result : undefined;
}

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
  const resolved = useSubjectBookAction(subjectId, locale);
  const openChapter = useChapterEntry(locale, subjectId);
  let action: ReadAction | null = null;
  if (resolved) {
    if (resolved.chapter) {
      const href = readingHref(resolved.chapter, subjectId, locale as Locale, workReturn);
      action = resolved.resume
        ? { kind: 'resume', href, saved: resolved.saved }
        : { kind: 'read', href, onClick: openChapter };
    } else {
      action = {
        href: contents,
        kind: 'contents',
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
