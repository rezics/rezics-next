import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { operationIsAdmitted, useOperationAdmission } from '../kernel/exposure';
import { viewerExposureLifetime, viewerExposureQuery } from '../kernel/viewer-exposure';
import { getLocale } from '../paraglide/runtime.js';
import { readerSessionSource } from '../reader/lifetime';
import { useSession } from '../session/query';
import { KnowledgeNavigationEntry, type KnowledgeNavigationOperations } from './navigation-page';
import { KnowledgeNavigationRoute } from './navigation-route';
import { knowledgeNavigationBinding } from './navigation-return';
import { useKnowledgeNavigationReturn, KnowledgeNavigationReturnLink } from './navigation-return-link';
import {
  KnowledgeNotebookCollaborationPanel,
  type KnowledgeNotebookCollaborationOperations,
} from './notebook-collaboration-panel';
import type { KnowledgeCollaborationRead } from './notebook-collaboration';
import { isKnowledgeId, type KnowledgePrivateAddress } from './private-knowledge';
import { KnowledgePrivateAccessEntry, KnowledgePrivatePage, type KnowledgePrivateOperations } from './private-page';
import {
  changeKnowledgeCollaborator,
  lookupKnowledgeCollaborator,
  readKnowledgeCollaborativeComparison,
  readKnowledgeCollaborativeHead,
  readKnowledgeCollaborativeOutline,
  readNotebookTitles,
  readKnowledgeCollaborationVisit,
  readKnowledgeCollaboratorsVisit,
  reviseKnowledgeCollaborativeHead,
} from './private-server';

const collaborationOperation = 'knowledge_notebook.collaboration';
const reviseOperation = 'knowledge_document.collaboration_revise';
const compareOperation = 'knowledge_document.collaboration_compare';

function headers(csrfToken: string) {
  return { 'X-CSRF-Token': csrfToken };
}

function useCollaborationVisit(notebookId: string) {
  const queryClient = useQueryClient();
  const session = useSession();
  const source = readerSessionSource(queryClient);
  const sessionRevision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const lifetime = viewerExposureLifetime(queryClient);
  const exposure = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const admission = useOperationAdmission(collaborationOperation);
  const reviseAllowed = useOperationAdmission(reviseOperation) === 'available';
  const compareAllowed = useOperationAdmission(compareOperation) === 'available';
  const locale = getLocale();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const observation =
    exposure.state === 'signed-in' && exposure.observation.subject === viewer ? exposure.observation : null;
  const visit = useMemo(() => {
    if (admission !== 'available' || !isKnowledgeId(viewer) || !csrfToken || !observation) return null;
    const expected = { viewer, csrfToken };
    const binding = knowledgeNavigationBinding(viewer, csrfToken, sessionRevision, String(observation.id), locale);
    const exposureKey = viewerExposureQuery(observation).queryKey;
    const admittedOperations = () => {
      const cached = queryClient.getQueryState(exposureKey);
      const proof = cached?.data;
      return cached?.status === 'success' &&
        proof?.subject === viewer &&
        proof.state !== 'denied' &&
        proof.state !== 'unavailable'
        ? proof.admitted
        : undefined;
    };
    const current = () => {
      const present = lifetime.getSnapshot();
      // Focus refreshes can update unrelated operations while keeping this visit admitted.
      return (
        source.snapshot() === sessionRevision &&
        present.state === 'signed-in' &&
        present.observation.id === observation.id &&
        present.observation.subject === viewer &&
        operationIsAdmitted(collaborationOperation, admittedOperations()) &&
        getLocale() === locale
      );
    };
    const subscribeRetirement = (retire: () => void) => {
      const check = () => {
        if (!current()) retire();
      };
      const unsubscribe = [
        source.subscribe(check),
        lifetime.subscribe(check),
        queryClient.getQueryCache().subscribe(check),
      ];
      check();
      return () => unsubscribe.forEach((stop) => stop());
    };
    return {
      expected,
      binding,
      current,
      subscribeRetirement,
      canRevise: () => operationIsAdmitted(reviseOperation, admittedOperations()),
      notebookId,
    };
  }, [admission, viewer, csrfToken, sessionRevision, observation, queryClient, source, lifetime, locale, notebookId]);
  const [checked, setChecked] = useState<{
    visit: NonNullable<typeof visit>;
    reviseAllowed: boolean;
    read: KnowledgeCollaborationRead;
  } | null>(null);
  useEffect(() => {
    if (!visit) {
      setChecked(null);
      return;
    }
    let live = true;
    const accept = (read: KnowledgeCollaborationRead) => {
      if (live && visit.current() && visit.canRevise() === reviseAllowed) setChecked({ visit, reviseAllowed, read });
    };
    void readKnowledgeCollaborationVisit({
      data: { notebookId, expected: visit.expected },
      headers: headers(visit.expected.csrfToken),
    }).then(accept, () => accept({ state: 'unavailable' }));
    return () => {
      live = false;
    };
  }, [visit, notebookId, reviseAllowed]);
  const observed = checked?.visit === visit ? checked?.read : undefined;
  const read =
    observed?.state === 'ready' && observed.role === 'editor' && (!reviseAllowed || !checked?.reviseAllowed)
      ? { ...observed, role: 'reader' as const }
      : observed;
  return { visit, locale, pending: !!visit && !observed, read, compareAllowed };
}

type Visit = NonNullable<ReturnType<typeof useCollaborationVisit>['visit']>;

const unavailable = async () => ({ state: 'unavailable' as const, status: 503 });

function privateCollaboratorOperations(notebookId: string): KnowledgePrivateOperations {
  return {
    prepare: unavailable,
    createNotebook: unavailable,
    createDocument: unavailable,
    listNotebooks: unavailable,
    selectPublication: unavailable,
    read: (address, expected) =>
      readKnowledgeCollaborativeHead({ data: { address, expected }, headers: headers(expected.csrfToken) }),
    readOutline: (input, expected) =>
      readKnowledgeCollaborativeOutline({ data: { ...input, expected }, headers: headers(expected.csrfToken) }),
    revise: (intent) =>
      reviseKnowledgeCollaborativeHead({
        data: { ...intent, ...intent.binding, notebookId },
        headers: headers(intent.binding.csrfToken),
      }),
    history: {
      read: unavailable,
      compare: (address, pair, expected) =>
        readKnowledgeCollaborativeComparison({
          data: { address, pair, expected },
          headers: headers(expected.csrfToken),
        }),
    },
  };
}

function managementOperations(visit: Visit): KnowledgeNotebookCollaborationOperations {
  const { expected, current, subscribeRetirement, notebookId } = visit;
  const call = headers(expected.csrfToken);
  return {
    current,
    subscribeRetirement,
    read: (cursor) => readKnowledgeCollaboratorsVisit({ data: { notebookId, expected, cursor }, headers: call }),
    lookup: (handle) => lookupKnowledgeCollaborator({ data: { expected, handle }, headers: call }),
    change: (intent) => changeKnowledgeCollaborator({ data: { notebookId, ...expected, ...intent }, headers: call }),
  };
}

function navigationOperations(visit: Visit, canFind: boolean): KnowledgeNavigationOperations {
  return {
    current: visit.current,
    subscribeRetirement: visit.subscribeRetirement,
    ...(canFind
      ? {
          findTitles: (request) =>
            readNotebookTitles({
              data: { ...request, notebookId: visit.notebookId, expected: visit.expected, collaboration: true },
              headers: headers(visit.expected.csrfToken),
            }),
        }
      : {}),
    async read(request) {
      if (request.kind !== 'outline') return { state: 'denied' };
      const result = await readKnowledgeCollaborativeOutline({
        data: { ...request, cursor: request.cursor ?? null, expected: visit.expected },
        headers: headers(visit.expected.csrfToken),
      });
      if (result.state === 'ready') return { state: 'ready', page: { kind: 'outline', ...result.page } };
      if (result.state === 'denied' || result.state === 'signed-out' || result.state === 'retired')
        return { state: result.state };
      if (result.state === 'stale' || result.state === 'not-found') return { state: 'changed' };
      return { state: 'unavailable' };
    },
  };
}

export function KnowledgeCollaborationNotebookRoute({ notebookId }: { notebookId: string }) {
  const { visit, pending, read, locale } = useCollaborationVisit(notebookId);
  const returning = useKnowledgeNavigationReturn();
  const management = useMemo(() => (visit ? managementOperations(visit) : null), [visit]);
  const outline = useOperationAdmission('knowledge_notebook.collaboration_outline');
  const document = useOperationAdmission('knowledge_document.collaboration_read');
  const canFind = outline === 'available' && document === 'available';
  const navigation = useMemo(() => (visit ? navigationOperations(visit, canFind) : null), [visit, canFind]);
  if (pending && visit && navigation) {
    return (
      <KnowledgeNavigationEntry
        address={{ kind: 'outline', notebookId, parentPlacementId: null }}
        locale={locale}
        binding={visit.binding}
        access="preparing"
        operations={navigation}
      />
    );
  }
  if (read?.state !== 'ready' || read.role === 'owner' || !visit || !navigation) {
    return (
      <KnowledgeNavigationRoute
        notebookId={notebookId}
        notebookTitle={read?.state === 'ready' && read.role === 'owner' && visit ? read.title : undefined}
        collaborationActions={
          read?.state === 'ready' && read.role === 'owner' && visit && management ? (
            <KnowledgeNotebookCollaborationPanel
              key={JSON.stringify([visit.binding, notebookId])}
              notebookId={notebookId}
              locale={locale}
              operations={management}
            />
          ) : undefined
        }
      />
    );
  }
  return (
    <KnowledgeNavigationEntry
      address={{ kind: 'outline', notebookId, parentPlacementId: null }}
      locale={locale}
      binding={visit.binding}
      access="available"
      operations={navigation}
      returning={returning}
      notebookTitle={read.title}
      role={read.role}
    />
  );
}

export function KnowledgeCollaborationDocumentRoute({ address }: { address: KnowledgePrivateAddress }) {
  const { visit, pending, read, locale, compareAllowed } = useCollaborationVisit(address.notebookId);
  const operations = useMemo(() => privateCollaboratorOperations(address.notebookId), [address.notebookId]);
  const resume = { kind: 'resume', ...address } as const;
  if (pending) return <KnowledgePrivateAccessEntry address={resume} locale={locale} access={{ state: 'preparing' }} />;
  if (!visit || read?.state !== 'ready' || read.role === 'owner')
    return <KnowledgePrivatePage address={resume} locale={locale} />;
  return (
    <KnowledgePrivateAccessEntry
      address={resume}
      locale={locale}
      operations={operations}
      notebookReturn={
        <KnowledgeNavigationReturnLink address={address} locale={locale} embedded binding={visit.binding} />
      }
      access={{
        state: 'ready',
        ...visit.expected,
        owner: visit.binding,
        read: 'available',
        readOutline: 'available',
        revise: read.role === 'editor' ? 'available' : 'denied',
        compare: read.role === 'editor' && compareAllowed ? 'available' : 'denied',
        createNotebook: 'denied',
        listNotebooks: 'denied',
        createDocument: 'denied',
        publication: 'denied',
        collaborationRole: read.role,
      }}
    />
  );
}
