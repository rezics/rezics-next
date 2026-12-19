import { KnowledgeSubjectNoteAction } from './navigation-route';
import { KnowledgePublicationReturnLink } from './publication-return';
import { KnowledgeTransferCaller } from './transfer-caller';
import { useLayoutEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import type { QueryClient } from '@tanstack/react-query';
import { useQueryClient } from '@tanstack/react-query';
import { useLoaderData, useParams, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { readerSessionSource } from '../reader/lifetime';
import { getLocale } from '../paraglide/runtime.js';
import { KnowledgeDocumentPage } from './page';
import {
  knowledgeExactHref,
  knowledgePublicDisclosure,
  readKnowledgeDocument,
  sameKnowledgeRequest,
  type KnowledgeReadRequest,
  type KnowledgeReadState,
} from './public-read';
import { KnowledgeDiscoveryReturnLink } from './discovery-panel';
import { parseKnowledgeDiscoveryReturn, parseKnowledgeDiscoveryReturnPath } from './discovery-visit';
import { knowledgeDocumentRequest } from './document-request';

export { knowledgeDocumentRequest, knowledgeDocumentSearch } from './document-request';

export { readKnowledgeDocument } from './public-read';
export { KnowledgeDocumentPage } from './page';
export { parseKnowledgePrivateAddress, parseKnowledgePrivateSubjectSearch } from './private-knowledge';
export { KnowledgePrivateAccessEntry, KnowledgePrivatePage } from './private-page';

export type KnowledgeDocumentVisit = {
  request: KnowledgeReadRequest;
  sessionRevision: number;
  page: KnowledgeReadState;
};

const retiredVisits = new WeakSet<KnowledgeDocumentVisit>();

function retireVisit(visit: KnowledgeDocumentVisit) {
  retiredVisits.add(visit);
  visit.page = { state: 'preparing' };
}

export async function openKnowledgeDocumentVisit(
  sessionRevision: number,
  request: KnowledgeReadRequest,
  read: (request: KnowledgeReadRequest) => Promise<KnowledgeReadState>,
): Promise<KnowledgeDocumentVisit> {
  return { request: { ...request }, sessionRevision, page: await read(request) };
}

export async function loadKnowledgeDocumentVisit(
  queryClient: QueryClient,
  request: KnowledgeReadRequest,
): Promise<KnowledgeDocumentVisit> {
  return openKnowledgeDocumentVisit(readerSessionSource(queryClient).publicReadSnapshot(), request, (current) =>
    readKnowledgeDocument({ data: current }),
  );
}

function displayedPage(
  visit: KnowledgeDocumentVisit,
  request: KnowledgeReadRequest,
  sessionRevision: number,
  loading: boolean,
): KnowledgeReadState {
  if (loading) return { state: 'preparing' };
  if (
    retiredVisits.has(visit) ||
    visit.sessionRevision !== sessionRevision ||
    !sameKnowledgeRequest(visit.request, request)
  )
    return { state: 'unavailable', status: 409 };
  return visit.page;
}

export function KnowledgeDocumentRoute() {
  const documentId = useParams({ from: '/knowledge/documents/$id' }).id;
  const search = useSearch({ from: '/knowledge/documents/$id' });
  const visit = useLoaderData({ from: '/knowledge/documents/$id' });
  const router = useRouter();
  const loading = useRouterState({ select: (state) => state.isLoading });
  const locale = getLocale();
  const request = knowledgeDocumentRequest(documentId, search.revisionId, locale, search) ?? visit.request;
  return (
    <KnowledgeDocumentCaller
      visit={visit}
      request={request}
      loading={loading}
      returnTo={parseKnowledgeDiscoveryReturnPath(search.returnTo, locale)}
      onRetry={() => {
        void router.invalidate();
      }}
    />
  );
}

export function KnowledgeDocumentPending() {
  const documentId = useParams({ from: '/knowledge/documents/$id' }).id;
  const search = useSearch({ from: '/knowledge/documents/$id' });
  const locale = getLocale();
  const request = knowledgeDocumentRequest(documentId, search.revisionId, locale, search) ?? {
    documentId,
    revisionId: search.revisionId ?? null,
    locale,
  };
  return <KnowledgeDocumentPage request={request} page={{ state: 'preparing' }} />;
}

export function KnowledgeDocumentCaller({
  visit,
  request,
  loading,
  onRetry,
  returnTo = null,
}: {
  visit: KnowledgeDocumentVisit;
  request: KnowledgeReadRequest;
  loading: boolean;
  onRetry: () => void;
  returnTo?: string | null;
}) {
  const queryClient = useQueryClient();
  const source = readerSessionSource(queryClient);
  const sessionRevision = useSyncExternalStore(source.subscribe, source.publicReadSnapshot, source.serverSnapshot);
  const active = useRef<{ visit: KnowledgeDocumentVisit; request: KnowledgeReadRequest } | null>(null);
  useLayoutEffect(() => {
    const previous = active.current;
    if (previous && (previous.visit !== visit || !sameKnowledgeRequest(previous.request, request))) {
      retireVisit(previous.visit);
    }
    active.current = { visit, request };
    if (
      !retiredVisits.has(visit) &&
      (visit.sessionRevision !== sessionRevision || !sameKnowledgeRequest(visit.request, request))
    ) {
      retireVisit(visit);
    }
  }, [request, sessionRevision, visit]);

  const [, refreshVisit] = useReducer((version: number) => version + 1, 0);
  useLayoutEffect(() => {
    function depart() {
      // Discard the body and open inspections before the browser freezes a history entry.
      retireVisit(visit);
      flushSync(refreshVisit);
    }
    window.addEventListener('pagehide', depart);
    return () => window.removeEventListener('pagehide', depart);
  }, [visit]);

  const connection = useRef(0);
  useLayoutEffect(() => {
    const current = ++connection.current;
    const stop = source.subscribe(() => {
      if (source.publicReadSnapshot() !== visit.sessionRevision) retireVisit(visit);
    });
    return () => {
      stop();
      queueMicrotask(() => {
        if (connection.current !== current) return;
        if (active.current?.visit === visit) return;
        retireVisit(visit);
      });
    };
  }, [visit, source]);

  const page = displayedPage(visit, request, sessionRevision, loading);
  const retry = () => {
    const current = active.current;
    if (
      current?.visit !== visit ||
      !sameKnowledgeRequest(current.request, request) ||
      loading ||
      source.publicReadSnapshot() !== sessionRevision
    )
      return;
    retireVisit(visit);
    onRetry();
  };
  const subjectReturn =
    page.state === 'ready'
      ? parseKnowledgeDiscoveryReturn(returnTo, request.locale, page.document.subjectId)
      : parseKnowledgeDiscoveryReturnPath(returnTo, request.locale);

  return (
    <>
      <KnowledgePublicationReturnLink documentId={request.documentId} locale={request.locale} />
      {subjectReturn ? <KnowledgeDiscoveryReturnLink href={subjectReturn} locale={request.locale} /> : null}
      <KnowledgeDocumentPage
        request={request}
        page={page}
        hasSubjectReturn={!!subjectReturn}
        noteAction={(subjectId, citation) => (
          <KnowledgeSubjectNoteAction subjectId={subjectId} locale={request.locale} citation={citation} />
        )}
        onRetry={retry}
        onSourceLost={() => {
          if (active.current?.visit === visit && visit.page === page) retireVisit(visit);
        }}
        readComparison={async (target) => {
          const current = () =>
            active.current?.visit === visit &&
            !retiredVisits.has(visit) &&
            source.publicReadSnapshot() === visit.sessionRevision &&
            getLocale() === request.locale &&
            sameKnowledgeRequest(visit.request, request);
          if (!current()) return { state: 'unavailable', status: 409 };
          const result = await readKnowledgeDocument({ data: target });
          return current() ? result : { state: 'unavailable', status: 409 };
        }}
        transfer={(document, onSourceLost) => {
          const exactAddress = knowledgeExactHref(request.locale, document.documentId, document.revisionId, {
            sha256: document.sourceSha256,
            publicationId: document.publicationId,
            ...(request.citation?.blockId !== undefined ? { blockId: request.citation.blockId } : {}),
          });
          return (
            <KnowledgeTransferCaller
              key={`${document.documentId}:${document.revisionId}`}
              source={{ representation: 'public', documentId: document.documentId, revisionId: document.revisionId }}
              title={document.title}
              publicPreview={{
                licence: document.licence,
                provenance: document.provenance ?? null,
                disclosure: knowledgePublicDisclosure(document),
              }}
              lifetime={document.publicationId}
              locale={request.locale}
              signInReturn={
                subjectReturn ? `${exactAddress}&returnTo=${encodeURIComponent(subjectReturn)}` : exactAddress
              }
              onSourceLost={onSourceLost}
            />
          );
        }}
      />
    </>
  );
}

export { KnowledgeNavigationRoute } from './navigation-route';
export { knowledgeNavigation } from './navigation';
export { KnowledgeDiscoverySlot, KnowledgeDiscoveryPanel, KnowledgeDiscoveryCaller } from './discovery-panel';
export type { KnowledgeDiscoverySlotProps, KnowledgeDiscoveryPanelProps } from './discovery-panel';
export {
  admitKnowledgeDiscovery,
  knowledgeDiscoveryExactHref,
  knowledgeDiscoveryWire,
  parseKnowledgeDiscoveryCursor,
  parseKnowledgeDiscoveryRequest,
  readKnowledgeDiscovery,
  KNOWLEDGE_DISCOVERY_PAGE_LIMIT,
} from './discovery';
export type { KnowledgeDiscoveryDocument, KnowledgeDiscoveryRead, KnowledgeDiscoveryRequest } from './discovery';
export {
  KnowledgeDiscoveryReading,
  parseKnowledgeDiscoveryReturn,
  parseKnowledgeDiscoveryReturnPath,
} from './discovery-visit';

export { isKnowledgeId } from './private-knowledge';
export { KnowledgeNavigationEntry } from './navigation-page';
export type { KnowledgeNavigationOperations } from './navigation-page';
export type { OrganizationOperations, OrganizationRequest } from './organization-read';
export { organizationCopy } from './organization-copy';
