import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useSession } from '../session/query';
import { KnowledgeDiscoveryCaller } from './discovery-panel';
import { readKnowledgeDiscoveryPage } from './discovery-read';
import { KnowledgeNavigationRoute } from './navigation-route';
import { KnowledgeSubjectNoteAction } from './note-action';
import { parseKnowledgeDiscoveryReturn, type KnowledgeDiscoveryBinding } from './discovery-visit';

type KnowledgeDiscoverySlotProps = {
  subjectId: string;
  locale: string;
  visitHref: string;
};

/** Default mount for a readable Subject. Missing discovery stays in this region. */
export function KnowledgeDiscoverySlot({ subjectId, locale, visitHref }: KnowledgeDiscoverySlotProps) {
  const queryClient = useQueryClient();
  const session = useSession();
  const source = readerSessionSource(queryClient);
  const sessionRevision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const returnTo = parseKnowledgeDiscoveryReturn(visitHref, locale, subjectId) ?? '';
  const binding: KnowledgeDiscoveryBinding = {
    subjectId,
    locale,
    visitHref: returnTo,
    sessionRevision,
  };
  const current = () => source.snapshot() === sessionRevision && getLocale() === locale && !retiredVisit.current;
  const retiredVisit = useRef(false);
  useLayoutEffect(() => {
    retiredVisit.current = false;
    const stop = source.subscribe(() => {
      if (source.snapshot() !== sessionRevision) retiredVisit.current = true;
    });
    return () => {
      retiredVisit.current = true;
      stop();
    };
  }, [source, sessionRevision, subjectId, locale, returnTo]);
  return (
    <>
      <KnowledgeDiscoveryCaller
        key={`${subjectId}:${locale}:${returnTo}:${sessionRevision}`}
        binding={binding}
        noteAction={<KnowledgeSubjectNoteAction subjectId={subjectId} locale={locale} />}
        returnTo={returnTo}
        current={current}
        read={(request) =>
          readKnowledgeDiscoveryPage({
            data: request,
            ...(csrfToken ? { headers: { 'X-CSRF-Token': csrfToken } } : {}),
          })
        }
      />
      {session.state === 'signed-in' && session.subject && csrfToken ? (
        <KnowledgeNavigationRoute key={JSON.stringify([subjectId, locale, visitHref])} subjectId={subjectId} />
      ) : null}
    </>
  );
}
