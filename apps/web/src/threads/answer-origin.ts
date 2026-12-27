import { QueryClientContext } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useContext, useEffect, useRef, type MouseEvent } from 'react';
import { subjectPublicationReturn } from '../features/pages/subject-community-navigation';
import { subjectDiscussionReturn } from '../features/pages/subject-visit-navigation';
import type { ExactRevisionIdentity } from './exact-revision';
import { exactRevisionHref } from './exact-revision-href';
import { historicalReaderSource, type HistoricalReaderSource } from './historical-reader-provenance';
import { isPublicationScopeId } from './publication-scope';

export type AnswerOrigin = {
  href: string;
  subjectId: string;
  threadId: string;
  questions: boolean;
};

type Arrival = {
  entry: string;
  revisionHref: string;
  source: HistoricalReaderSource;
  generation: number;
  origin: AnswerOrigin;
};

// One same-tab arrival per router. No post, title, excerpt or decision travels with the link.
const arrivals = new WeakMap<AnyRouter, Arrival>();

export function useAnswerOpening() {
  const router = useRouter({ warn: false });
  const client = useContext(QueryClientContext);
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  return (
    event: MouseEvent<HTMLAnchorElement>,
    threadId: string,
    subjectReturn: string | undefined,
    locale: string,
  ) => {
    const link = event.currentTarget;
    if (
      !router ||
      !client ||
      !subjectReturn ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      event.shiftKey ||
      (link.target && link.target !== '_self') ||
      link.hasAttribute('download')
    )
      return;
    const href = subjectDiscussionReturn(subjectReturn, locale);
    const subjectId = href?.split('/')[3];
    if (!href || !isPublicationScopeId(subjectId) || !subjectPublicationReturn(href, [subjectId], locale, threadId))
      return;
    const from = router.state.resolvedLocation;
    const revisionHref = link.getAttribute('href');
    if (!revisionHref || !from?.state.__TSR_key || router.history.location.state.__TSR_key !== from.state.__TSR_key)
      return;
    const source = historicalReaderSource(client);
    const generation = source.revision();
    const questions = new URL(href, 'https://rezics.invalid').pathname.endsWith('/questions');
    cancel.current?.();
    const stop = router.subscribe('onBeforeNavigate', ({ fromLocation, toLocation }) => {
      stop();
      cancel.current = undefined;
      const entry = toLocation.state.__TSR_key;
      if (
        entry &&
        fromLocation?.state.__TSR_key === from.state.__TSR_key &&
        toLocation.state.__TSR_index === from.state.__TSR_index + 1 &&
        toLocation.publicHref === revisionHref &&
        source.revision() === generation
      ) {
        arrivals.set(router, {
          entry,
          revisionHref,
          source,
          generation,
          origin: { href, subjectId, threadId, questions },
        });
      }
    });
    cancel.current = stop;
  };
}

export function answerOrigin(
  router: AnyRouter,
  source: HistoricalReaderSource,
  identity: ExactRevisionIdentity,
  locale: string,
) {
  const arrival = arrivals.get(router);
  const location = router.history.location;
  if (
    arrival &&
    arrival.entry === location.state.__TSR_key &&
    arrival.revisionHref === location.href &&
    arrival.revisionHref === exactRevisionHref(identity, locale) &&
    arrival.source === source &&
    arrival.generation === source.revision()
  )
    return arrival.origin;
}
