import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Plus } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useOperationAdmission } from '../kernel/exposure';
import { viewerExposureQuery } from '../kernel/viewer-exposure';
import { browserObservation } from '../reader/lifetime/index';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { readerSessionSource } from '../reader/lifetime';
import { useSession } from '../session/query';
import { isKnowledgeId } from './private-knowledge';
import {
  readKnowledgeNavigationVisit,
  readNotebookTitles,
  readNotebookBodies,
  readKnowledgeOrganizationVisit,
  prepareKnowledgeOrganizationVisit,
  moveKnowledgeOrganizationPlacement,
  readKnowledgeNotebookMetadataVisit,
  readKnowledgeNotebookTrashVisit,
  renameKnowledgeNotebookVisit,
  downloadKnowledgeNotebookBackupRequest,
  prepareKnowledgeTransferRequest,
  previewKnowledgeRestoreRequest,
  restoreKnowledgeFileRequest,
} from './private-server';
import {
  KnowledgeNavigationEntry,
  type KnowledgeNavigationAccess,
  type KnowledgeNavigationOperations,
} from './navigation-page';
import type { KnowledgeNavigationAddress } from './navigation-read';
import { knowledgeNavigationBinding, knowledgeOwnerExposureRevision } from './navigation-return';
import { useKnowledgeNavigationReturn } from './navigation-return-link';
import { KnowledgeDetails, knowledgeControl } from './workspace';
import { ExportNotebook } from './notebook-export-panel';
import { ImportFolder } from './folder-import';
import { KnowledgeRestorePanel } from './restore-panel';
import type { KnowledgeRestoreAddress } from './restore-transfer';
import type { KnowledgeRestoreOperations } from './restore-visit';
import { KnowledgeNotebookRenamePanel } from './notebook-rename-panel';
import { KnowledgeNotebookTrashPanel, type KnowledgeNotebookTrashOperations } from './notebook-trash-panel';

/** Public SSR renders preparation only. Account-private operands start after browser session/exposure admission. */
export function KnowledgeNavigationRoute({
  notebookId,
  subjectId,
  collaborationActions,
  notebookTitle,
}: {
  notebookId?: string;
  subjectId?: string;
  collaborationActions?: ReactNode;
  notebookTitle?: string | undefined;
}) {
  const client = useQueryClient();
  const [outlineVisit, refreshOutline] = useState(0);
  const [renamed, setRenamed] = useState<{ source: KnowledgeNavigationOperations; title: string }>();
  const returning = useKnowledgeNavigationReturn();
  const session = useSession();
  const source = readerSessionSource(client);
  const sessionRevision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const lifetime = browserObservation(client);
  const exposure = useSyncExternalStore(lifetime.subscribe, lifetime.getSnapshot, lifetime.getServerSnapshot);
  const owned = useOperationAdmission('knowledge_notebook.owned_list');
  const search = useOperationAdmission('knowledge_notebook.search');
  const outline = useOperationAdmission('knowledge_notebook.outline');
  const move = useOperationAdmission('knowledge_notebook.move_placement');
  const history = useOperationAdmission('knowledge_notebook.structure_history');
  const create = useOperationAdmission('knowledge_notebook.create');
  const createDocument = useOperationAdmission('knowledge_document.create');
  const readDocument = useOperationAdmission('knowledge_document.private_read');
  const ownExport = useOperationAdmission('knowledge_document.own_export');
  const canCreateChild = createDocument === 'available' && readDocument === 'available';
  const metadata = useOperationAdmission('knowledge_notebook.metadata');
  const rename = useOperationAdmission('knowledge_notebook.rename');
  const trash = useOperationAdmission('knowledge_notebook.trash_list');
  const documentRestorePreview = useOperationAdmission('knowledge_document.restore_preview');
  const documentRestore = useOperationAdmission('knowledge_document.restore_from_export');
  const notebookBackup = useOperationAdmission('knowledge_notebook.backup');
  const notebookRestorePreview = useOperationAdmission('knowledge_notebook.restore_preview');
  const notebookRestore = useOperationAdmission('knowledge_notebook.restore_from_backup');
  const documentLifecycle = useOperationAdmission('knowledge_document.lifecycle');
  const canRestore =
    notebookId === undefined
      ? notebookRestorePreview === 'available' && notebookRestore === 'available'
      : documentRestorePreview === 'available' && documentRestore === 'available';
  const canBackup = notebookId !== undefined && notebookBackup === 'available';
  const canResumeRestore =
    notebookId === undefined
      ? outline === 'available'
      : readDocument === 'available' && documentLifecycle === 'available';
  const admission = notebookId === undefined ? owned : outline;
  const locale = getLocale();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  let exposureRevision = 'closed';
  const exposureKey = exposure.state === 'signed-in' ? viewerExposureQuery(exposure.observation).queryKey : undefined;
  const revision = () =>
    exposure.state === 'signed-in' && exposureKey
      ? knowledgeOwnerExposureRevision(exposure.observation, client.getQueryState(exposureKey))
      : 'closed';
  if (exposure.state === 'signed-in' && exposure.observation.subject === viewer) exposureRevision = revision();
  let access: KnowledgeNavigationAccess = 'preparing';
  if (session.state === 'signed-out') access = 'signed-out';
  else if (session.state === 'unavailable') access = 'unavailable';
  else if (
    viewer &&
    isKnowledgeId(viewer) &&
    csrfToken &&
    exposure.state === 'signed-in' &&
    exposure.observation.subject === viewer
  )
    access = admission === 'available' ? 'available' : admission === 'unknown' ? 'preparing' : admission;
  const binding =
    viewer && csrfToken
      ? knowledgeNavigationBinding(viewer, csrfToken, sessionRevision, exposureRevision, locale)
      : 'closed';
  const operations = useMemo<KnowledgeNavigationOperations>(
    () => ({
      canCreateChild,
      canOpenLinkedPages: readDocument === 'available' && outline === 'available',
      ...(notebookId === undefined &&
      subjectId === undefined &&
      outline === 'available' &&
      readDocument === 'available' &&
      search === 'available'
        ? {
            findAcross: (request, signal) =>
              readNotebookBodies({
                signal,
                data: { ...request, expected: { viewer, csrfToken } },
                headers: { 'X-CSRF-Token': csrfToken ?? '' },
              }),
          }
        : {}),
      ...(notebookId && readDocument === 'available' && search === 'available'
        ? {
            findBodies: (request, signal) =>
              readNotebookBodies({
                signal,
                data: { ...request, notebookId, expected: { viewer, csrfToken } },
                headers: { 'X-CSRF-Token': csrfToken ?? '' },
              }),
          }
        : {}),
      ...(notebookId && readDocument === 'available'
        ? {
            findTitles: (request) =>
              readNotebookTitles({
                data: { ...request, notebookId, expected: { viewer, csrfToken }, collaboration: false },
                headers: { 'X-CSRF-Token': csrfToken ?? '' },
              }),
          }
        : {}),
      read: (request, signal) =>
        readKnowledgeNavigationVisit({
          ...(signal ? { signal } : {}),
          data: { request, expected: { viewer, csrfToken } },
          headers: { 'X-CSRF-Token': csrfToken ?? '' },
        }),
      ...(notebookId !== undefined && move === 'available' && history === 'available'
        ? {
            organization: {
              read: (request: import('./organization-read').OrganizationRequest) =>
                readKnowledgeOrganizationVisit({
                  data: { request, expected: { viewer, csrfToken } },
                  headers: { 'X-CSRF-Token': csrfToken ?? '' },
                }),
              prepare: () =>
                prepareKnowledgeOrganizationVisit({
                  data: { viewer, csrfToken },
                  headers: { 'X-CSRF-Token': csrfToken ?? '' },
                }),
              move: (intent: import('./organization-read').OrganizationIntent) =>
                moveKnowledgeOrganizationPlacement({
                  data: intent,
                  headers: { 'X-CSRF-Token': intent.binding.csrfToken },
                }),
            },
          }
        : {}),
      current: () =>
        lifetime.getSnapshot() === exposure &&
        source.snapshot() === sessionRevision &&
        revision() === exposureRevision &&
        getLocale() === locale,
      subscribeRetirement: (retire) => {
        const stopSession = source.subscribe(retire);
        const stopExposure = client.getQueryCache().subscribe((event) => {
          if (
            event.query.queryKey[0] === 'exposure' &&
            event.query.queryKey[1] === 'viewer' &&
            revision() !== exposureRevision
          )
            retire();
        });
        return () => {
          stopSession();
          stopExposure();
        };
      },
    }),
    [binding, notebookId, subjectId, outline, move, history, canCreateChild, readDocument, search, lifetime, exposure],
  );
  const trashOperations = useMemo<KnowledgeNotebookTrashOperations | undefined>(() => {
    const { current, subscribeRetirement } = operations;
    if (!notebookId || !current || !subscribeRetirement || trash !== 'available') return;
    return {
      read: (request) =>
        readKnowledgeNotebookTrashVisit({
          data: { notebookId, request, expected: { viewer, csrfToken } },
          headers: { 'X-CSRF-Token': csrfToken ?? '' },
        }),
      current,
      subscribeRetirement,
    };
  }, [operations, notebookId, trash, viewer, csrfToken]);
  const restoreAddress = useMemo<KnowledgeRestoreAddress>(
    () => (notebookId === undefined ? { kind: 'notebook' } : { kind: 'document', notebookId }),
    [notebookId],
  );
  const restoreOperations = useMemo<KnowledgeRestoreOperations | undefined>(() => {
    const { current, subscribeRetirement } = operations;
    if (subjectId !== undefined || access !== 'available' || !viewer || !csrfToken || !current || !subscribeRetirement)
      return;
    if (!canRestore && !canBackup) return;
    const expected = { viewer, csrfToken };
    const headers = { 'X-CSRF-Token': csrfToken };
    return {
      current: () => lifetime.getSnapshot() === exposure && current(),
      subscribeRetirement(retire) {
        const stopNavigation = subscribeRetirement(retire);
        const stopExposure = lifetime.subscribeRetirement(retire);
        return () => {
          stopNavigation();
          stopExposure();
        };
      },
      prepare: () => prepareKnowledgeTransferRequest({ data: expected, headers }),
      preview: (bytes) =>
        previewKnowledgeRestoreRequest({ data: { address: restoreAddress, bytes, expected }, headers }),
      restore: (intent) =>
        restoreKnowledgeFileRequest({
          data: { ...intent, ...intent.binding },
          headers: { 'X-CSRF-Token': intent.binding.csrfToken },
        }),
      ...(canBackup && notebookId !== undefined
        ? { backup: () => downloadKnowledgeNotebookBackupRequest({ data: { notebookId, expected }, headers }) }
        : {}),
    };
  }, [operations, lifetime, exposure, subjectId, access, viewer, csrfToken, canRestore, canBackup, restoreAddress]);
  const address = useMemo<KnowledgeNavigationAddress>(
    () =>
      notebookId === undefined
        ? { kind: 'owned', ...(subjectId === undefined ? {} : { subjectId }) }
        : { kind: 'outline', notebookId, parentPlacementId: null },
    [notebookId, subjectId],
  );
  // An ordinary owner can open a notebook without joining the collaboration pilot.
  const [opened, setOpened] = useState<{ source: KnowledgeNavigationOperations; title: string }>();
  useEffect(() => {
    if (
      !notebookId ||
      notebookTitle ||
      subjectId ||
      !viewer ||
      !csrfToken ||
      metadata !== 'available' ||
      access !== 'available' ||
      !operations.current?.()
    )
      return;
    const request = new AbortController();
    void readKnowledgeNotebookMetadataVisit({
      data: { notebookId, expected: { viewer, csrfToken } },
      headers: { 'X-CSRF-Token': csrfToken },
      signal: request.signal,
    }).then(
      (result) => {
        if (
          !request.signal.aborted &&
          operations.current?.() &&
          result.state === 'ready' &&
          result.metadata.notebookId === notebookId
        )
          setOpened({ source: operations, title: result.metadata.title });
      },
      () => {
        /* The outline still has its own admission and accessible heading. */
      },
    );
    return () => request.abort();
  }, [operations, access, metadata, notebookId, notebookTitle, subjectId, viewer, csrfToken]);
  if (opened && opened.source !== operations) setOpened(undefined);
  if (renamed && renamed.source !== operations) setRenamed(undefined);
  const attached = subjectId !== undefined;
  if (attached && (session.state !== 'signed-in' || !viewer || !isKnowledgeId(subjectId))) return null;
  const renameCurrent = metadata === 'available' && rename === 'available' ? operations.current : undefined;
  const canStartDocument =
    !attached &&
    access === 'available' &&
    canCreateChild &&
    (notebookId ? metadata === 'available' : create === 'available' || outline === 'available');
  const notebookActions =
    !attached && notebookId && access === 'available' && (renameCurrent || trashOperations || restoreOperations) ? (
      <div className="min-w-0 space-y-3">
        {renameCurrent ? (
          <KnowledgeNotebookRenamePanel
            key={binding}
            notebookId={notebookId}
            locale={locale}
            read={(notebookId) =>
              readKnowledgeNotebookMetadataVisit({
                data: { notebookId, expected: { viewer, csrfToken } },
                headers: { 'X-CSRF-Token': csrfToken ?? '' },
              })
            }
            prepare={() =>
              prepareKnowledgeOrganizationVisit({
                data: { viewer, csrfToken },
                headers: { 'X-CSRF-Token': csrfToken ?? '' },
              })
            }
            rename={(intent) =>
              renameKnowledgeNotebookVisit({
                data: intent,
                headers: { 'X-CSRF-Token': intent.binding.csrfToken },
              })
            }
            onRename={(title) => setRenamed({ source: operations, title })}
            current={renameCurrent}
            subscribeRetirement={operations.subscribeRetirement}
          />
        ) : null}
        {trashOperations ? (
          <KnowledgeNotebookTrashPanel
            binding={binding}
            notebookId={notebookId}
            locale={locale}
            operations={trashOperations}
          />
        ) : null}
      </div>
    ) : undefined;
  const restorePanel = restoreOperations ? (
    <KnowledgeRestorePanel
      key={JSON.stringify([binding, restoreAddress, canRestore, canBackup, canResumeRestore])}
      address={restoreAddress}
      locale={locale}
      operations={restoreOperations}
      canRestore={canRestore}
      canResume={canResumeRestore}
    />
  ) : null;
  const navigation = (
    <KnowledgeNavigationEntry
      outlineVisit={outlineVisit}
      address={address}
      locale={locale}
      binding={binding}
      access={access}
      operations={operations}
      embedded={attached}
      notebookTitle={
        renamed?.source === operations
          ? renamed.title
          : (notebookTitle ??
            (opened?.source === operations && metadata === 'available' && access === 'available'
              ? opened.title
              : undefined))
      }
      primaryAction={
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {canStartDocument && (
            <Link
              to="/knowledge/new"
              search={notebookId ? { rootNotebookId: notebookId } : { destination: 'notebook' }}
              preload={false}
              className={buttonVariants({ className: knowledgeControl })}
            >
              <Plus aria-hidden />
              {m.knowledge_private_create_kind({}, { locale })}
            </Link>
          )}
          {canStartDocument &&
            documentLifecycle === 'available' &&
            notebookId &&
            viewer &&
            csrfToken &&
            operations.current &&
            operations.subscribeRetirement && (
              <ImportFolder
                key={JSON.stringify([binding, notebookId])}
                notebookId={notebookId}
                locale={locale}
                viewer={viewer}
                csrfToken={csrfToken}
                current={operations.current}
                subscribeRetirement={operations.subscribeRetirement}
                refresh={() => refreshOutline((visit) => visit + 1)}
              />
            )}
          {!attached &&
            access === 'available' &&
            notebookId &&
            viewer &&
            csrfToken &&
            readDocument === 'available' &&
            ownExport === 'available' &&
            metadata === 'available' &&
            operations.current &&
            operations.subscribeRetirement && (
              <ExportNotebook
                key={JSON.stringify([binding, notebookId, notebookTitle])}
                notebookId={notebookId}
                viewer={viewer}
                csrfToken={csrfToken}
                current={operations.current}
                subscribeRetirement={operations.subscribeRetirement}
                read={operations.read}
                locale={locale}
                binding={binding}
              />
            )}
          {collaborationActions}
        </div>
      }
      actions={
        notebookActions ? (
          <KnowledgeDetails label={m.rw_knowledge_manage({}, { locale })}>
            {notebookActions}
            {restorePanel}
          </KnowledgeDetails>
        ) : (
          restorePanel
        )
      }
      returning={attached ? undefined : returning}
      retryAccess={() => {
        void client.invalidateQueries({ queryKey: ['session'], exact: true });
        if (exposureKey) void client.invalidateQueries({ queryKey: exposureKey, exact: true });
      }}
    />
  );
  if (!attached) return navigation;
  return (
    <section className="min-w-0 space-y-3" aria-label={m.rw_knowledge_writing({}, { locale })}>
      <h2 className="text-base font-semibold">{m.rw_knowledge_writing({}, { locale })}</h2>
      {navigation}
    </section>
  );
}
