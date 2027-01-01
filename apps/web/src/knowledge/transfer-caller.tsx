import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOperationAdmission } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import { browserObservation } from '../reader/lifetime/index';
import { readerSessionSource } from '../reader/lifetime';
import { useSession } from '../session/query';
import { websiteSignInHref } from '../session/return-target';
import { getLocale } from '../paraglide/runtime.js';
import { exportKnowledgePublicTransferRequest } from './transfer-server';
import {
  copyKnowledgeTransferRequest,
  exportKnowledgeOwnTransferRequest,
  prepareKnowledgeTransferRequest,
  readKnowledgeCopyRequest,
  readKnowledgeNavigationVisit,
} from './private-server';
import { KnowledgeTransferEntry, type PrivateTransferState } from './transfer-panel';
import {
  admitKnowledgePublicProvenance,
  knowledgePublicDisclosure,
  type KnowledgePublicReusePreview,
} from './public-read';
import { parseReferenceManifest } from './reference-model';
import type { KnowledgeTransferBinding, KnowledgeTransferSource } from './transfer';
import type { KnowledgeTransferOperations } from './transfer-visit';

/** Compare the already admitted native envelope with the reading, without reserializing the download. */
function matchesPublicExport(bytes: string, disclosure: string) {
  const envelope = JSON.parse(bytes) as {
    selection: Parameters<typeof knowledgePublicDisclosure>[0] & { representation: string };
    references: unknown;
    provenance: unknown;
  };
  const references = parseReferenceManifest(envelope.references);
  const provenance = admitKnowledgePublicProvenance(envelope.provenance);
  return (
    envelope.selection.representation === 'public' &&
    !!references &&
    (envelope.provenance === null || !!provenance) &&
    knowledgePublicDisclosure({ ...envelope.selection, references, provenance }) === disclosure
  );
}

/** Every callback rechecks the same caller lifetime; replacement closes private review and local download bytes. */
export function KnowledgeTransferCaller({
  source,
  title,
  publicPreview,
  locale,
  binding = null,
  blocked = false,
  lifetime = '',
  signInReturn,
  onSourceLost,
  onPrivateStateChange,
}: {
  source: KnowledgeTransferSource;
  title: string;
  publicPreview?: KnowledgePublicReusePreview | undefined;
  locale: string;
  binding?: KnowledgeTransferBinding | null;
  blocked?: boolean;
  lifetime?: string;
  signInReturn?: string;
  onSourceLost?: () => void;
  onPrivateStateChange?: (state: PrivateTransferState) => void;
}) {
  const client = useQueryClient();
  const session = useSession();
  const sessionSource = readerSessionSource(client);
  const sessionRevision = useSyncExternalStore(
    sessionSource.subscribe,
    sessionSource.snapshot,
    sessionSource.serverSnapshot,
  );
  const exposureSource = browserObservation(client);
  const exposure = useSyncExternalStore(
    exposureSource.subscribe,
    exposureSource.getSnapshot,
    exposureSource.getServerSnapshot,
  );
  const publicExport = useOperationAdmission('knowledge_document.public_export');
  const ownExport = useOperationAdmission('knowledge_document.own_export');
  const copy = useOperationAdmission('knowledge_document.copy');
  const owned = useOperationAdmission('knowledge_notebook.owned_list');
  const outline = useOperationAdmission('knowledge_notebook.outline');
  const privateRead = useOperationAdmission('knowledge_document.private_read');
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const exposureKey = exposure.state === 'signed-in' ? viewerExposureQuery(exposure.observation).queryKey : null;
  const revision = () => {
    const current = exposureKey ? client.getQueryState(exposureKey) : client.getQueryState(['exposure', 'anonymous']);
    return JSON.stringify([
      exposure,
      current?.status,
      current?.dataUpdateCount,
      current?.dataUpdatedAt,
      current?.isInvalidated,
    ]);
  };
  const exposureRevision = revision();
  const admitted = !!viewer && !!csrfToken && exposure.state === 'signed-in' && exposure.observation.subject === viewer;
  const canExport = (source.representation === 'public' ? publicExport : ownExport) === 'available';
  const canCopy = admitted && [copy, owned, outline, privateRead].every((value) => value === 'available');
  const signInHref = signInReturn && session.state === 'signed-out' ? websiteSignInHref(signInReturn) : undefined;
  const owner = JSON.stringify([
    source,
    publicPreview?.disclosure,
    viewer,
    csrfToken,
    sessionRevision,
    exposureRevision,
    locale,
    lifetime,
    binding,
    blocked,
    canExport,
    canCopy,
  ]);
  const active = useRef<string | null>(null);
  useLayoutEffect(() => {
    // A pending publication cannot retire the export and copy controls still on screen.
    active.current = owner;
    return () => {
      if (active.current === owner) active.current = null;
    };
  }, [owner]);
  const operations = useMemo<KnowledgeTransferOperations>(() => {
    const expected = { viewer: viewer!, csrfToken: csrfToken! };
    const headers = { 'X-CSRF-Token': csrfToken ?? '' };
    return {
      current: () =>
        active.current === owner &&
        sessionSource.snapshot() === sessionRevision &&
        revision() === exposureRevision &&
        getLocale() === locale,
      subscribeRetirement: (retire) => {
        const stopSession = sessionSource.subscribe(retire);
        const stopExposure = client.getQueryCache().subscribe((event) => {
          if (event.query.queryKey[0] === 'exposure' && revision() !== exposureRevision) retire();
        });
        const stopObservation = exposureSource.subscribe(retire);
        return () => {
          stopSession();
          stopExposure();
          stopObservation();
        };
      },
      export: async (selected) => {
        if (selected.representation === 'authoring')
          return exportKnowledgeOwnTransferRequest({ data: { source: selected, expected }, headers });
        const exported = await exportKnowledgePublicTransferRequest({ data: selected });
        if (
          exported.state === 'ready' &&
          publicPreview?.disclosure &&
          !matchesPublicExport(exported.bytes, publicPreview.disclosure)
        )
          return { state: 'changed' };
        return exported;
      },
      prepare: () => prepareKnowledgeTransferRequest({ data: expected, headers }),
      navigate: (request, signal) => readKnowledgeNavigationVisit({ data: { request, expected }, headers, signal }),
      copy: (intent) => copyKnowledgeTransferRequest({ data: { ...intent, ...intent.binding }, headers }),
      readback: (receipt) => readKnowledgeCopyRequest({ data: { receipt, expected }, headers }),
    };
  }, [owner]);
  return (
    <KnowledgeTransferEntry
      key={owner}
      source={source}
      title={title}
      publicPreview={publicPreview}
      locale={locale}
      operations={operations}
      binding={binding}
      blocked={blocked}
      canExport={canExport}
      canCopy={canCopy}
      signInHref={signInHref}
      {...(onPrivateStateChange ? { onPrivateStateChange } : {})}
      {...(onSourceLost ? { onSourceLost } : {})}
    />
  );
}
