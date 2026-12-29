import type { ManagedCollectionReader } from '../semantic/contract/collection-subject.ts';
import { canCiteIntroduction } from '../content/about-post.ts';
import { initializeEventTypes } from '../events/catalogue.ts';
import {
  ensureContentApplication,
  createNativeContentRealmApplication,
  readRealmSubjectIdentityMappings,
  nativeRealmEvidenceHost,
  bindContentRealmApplication,
} from '../content/adapters/index.ts';
import { createRealmScopeEvidence, ensureCommunityApplication } from '../community/adapters/index.ts';
import {
  bindOrdinaryContentLifecycle,
  nativeContentLifecycle,
  nativeContextAccess,
  createSubjectScopeEvidence,
} from '../semantic/adapters/index.ts';
import { bindContextAccess } from '../semantic/context-access-port.ts';
import * as zoneMedia from '../content/zone-presentation-media.ts';
import { createZoneResourceAccess } from '../zones/adapters/index.ts';
import {
  bindZoneResourceAccess,
  bindZoneResourceApplication,
  createZoneResourceApplication,
} from '../zones/resource-application.ts';
import { withRealmDisclosureWork } from '../search/adapters/index.ts';
import { MAX_CONSENTED_SCOPES } from '@rezics/auth-contract';
import { createCommunityHttpDeclaration } from '../community/http-declaration.ts';
import {
  assertReceiptKeyRing,
  configuredReceiptKeys,
  configureReceiptKeys,
  readReceiptKeyRing,
} from '../command/receipt-key.ts';
import { randomBytes } from 'node:crypto';
import { zoneViewerActionResource } from '../zones/index.ts';
import { zoneBookContent } from '../composition/zone-books.ts';
import { ProblemError } from './problem.ts';
import { accessActionCatalogue, assertInternalActionDeclarations, createAccess } from '../access/factory.ts';
import { assertDeclaredResourceTypes } from '../access/resource-roles.ts';
import {
  viewerActionBindingActions,
  type ViewerActionResources,
  type ViewerActionResource,
  type ViewerActionBindings,
} from '../access/viewer-actions.ts';
import { contextViewerActionResource, subjectViewerActionResources } from '../semantic/viewer-actions.ts';
import { accountViewerActionResource } from '../access/account-viewer-actions.ts';
import { collectionViewerActionResource } from '../library/collection-reads.ts';
import { systemCommunityAmbient } from '../community/declaration.ts';
import { systemClock } from '../clock.ts';
import { bindHostedReadingPort } from '../library/hosted-reading-bind.ts';
import { createNativeHostedReadingPort } from '../content/adapters/hosted-reading.ts';
import { createNativePagePorts } from '../presentation/adapters/semantic-page.ts';
import { bindPageApplication, createPageApplication } from '../presentation/page-application.ts';
import type { Access, AccessConfig, Actor } from '../request/access.ts';
import { claimBookDetailAdmission, issueBookDetailAdmission } from './book-detail-admission.ts';
import { searchRoutes } from '../search/http/routes.ts';
import { configureDefinitionCatalogue } from '../semantic/definition-catalogue.ts';
import { subjectRoutes } from '../semantic/http/subjects.ts';
import { createApp } from './app.ts';
import { actionCatalogue, bindKernelActionCatalogue } from './request.ts';
import { createKernelAccessResolver, KernelAccessCompositionError } from './kernel-access.ts';
import { realmAwareContentAccess } from '../resource/content-access.ts';
import { createWorkClient, type WorkClient } from '../work/client.ts';
import { bindExecutionContract } from '../command/execution-contract.ts';
import { workExecutionPort } from '../work/selected-runtime.ts';
import { historyExecutionPort } from '../history/application/index.ts';
import type { KernelDependencies } from './kernel.ts';

/** Bind the native capabilities before constructing a public or private HTTP app.
 * Each isolate builds its own Access and its own Viewer readers. */
export function prepareKernel(dependencies: KernelDependencies) {
  bindOrdinaryContentLifecycle(nativeContentLifecycle());
  bindContextAccess(nativeContextAccess());
  bindZoneResourceApplication(
    createZoneResourceApplication(bindZoneResourceAccess(createZoneResourceAccess()), zoneMedia),
  );
  bindPageApplication(createPageApplication(createNativePagePorts()));
  const contentRuntime = ensureContentApplication({
    ...(dependencies.clock ? { clock: dependencies.clock } : {}),
    ...(dependencies.content?.now ? { now: dependencies.content.now } : {}),
    ...(dependencies.content?.id ? { id: dependencies.content.id } : {}),
  });
  bindContentRealmApplication(
    createNativeContentRealmApplication(
      {
        parent: createRealmScopeEvidence(nativeRealmEvidenceHost).observe,
        subject: createSubjectScopeEvidence(nativeRealmEvidenceHost).observe,
        readIdentityMappings: readRealmSubjectIdentityMappings,
        withWork: (reader, work, maximum, run) => withRealmDisclosureWork(reader, work, maximum, run),
      },
      contentRuntime.ambient.now,
    ),
  );
  initializeEventTypes();
  const bindKernelExecution = (client: WorkClient) =>
    bindExecutionContract(client, workExecutionPort(), historyExecutionPort);
  let opened: Promise<WorkClient> | undefined;
  const workClient = (): Promise<WorkClient> => {
    if (dependencies.workClient) return Promise.resolve(bindKernelExecution(dependencies.workClient));
    const url = dependencies.pool.options.connectionString;
    if (!url) return Promise.reject(new Error('Work client requires the pool connection string'));
    opened ??= createWorkClient(url, dependencies.pool).then(bindKernelExecution);
    return opened;
  };
  const sourceClock = dependencies.clock ?? systemClock;
  const clock = () => {
    const instant = sourceClock();
    if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) throw new TypeError('Invalid command clock');
    return instant;
  };
  const communityAmbient = {
    deadlineNow: dependencies.deadlineNow ?? systemCommunityAmbient.deadlineNow,
  };
  // The owner composition root installs Community domain ports before entering this low-level mount.
  // Bind the per-kernel deadline ambient without replacing those Content-owned schema bindings.
  ensureCommunityApplication(communityAmbient);
  const communityHttp = createCommunityHttpDeclaration(communityAmbient);
  const tokens = dependencies.tokens ?? {
    current: 1,
    keys: new Map([[1, new Uint8Array(randomBytes(32))]]),
  };
  configureDefinitionCatalogue(dependencies.pool, tokens);
  const receiptKeys = readReceiptKeyRing(
    process.env,
    dependencies.receiptKeys ?? configuredReceiptKeys(dependencies.pool),
  );
  assertReceiptKeyRing(receiptKeys, tokens);
  configureReceiptKeys(dependencies.pool, receiptKeys);
  let composedActions: AccessConfig['actions'] | undefined;
  const accessFactory = typeof dependencies.access === 'function' ? dependencies.access : createAccess;
  const { resolveAccess, realmRoleReader, installedAccess } = createKernelAccessResolver({
    pool: dependencies.pool,
    tokens,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    composedActions: () => composedActions,
    access:
      typeof dependencies.access === 'object'
        ? dependencies.access
        : (config) =>
            accessFactory({
              ...config,
              ...(dependencies.resourceRoles ? { resourceRoles: dependencies.resourceRoles } : {}),
            }),
    ...(dependencies.realmRoleReader === undefined ? {} : { realmRoleReader: dependencies.realmRoleReader }),
  });

  let viewerBindings: ViewerActionBindings | undefined;
  const application = (prepareJsonBodies: readonly string[] = []) =>
    createApp({
      ...dependencies,
      prepareJsonBodies,
      access: (config) => realmAwareContentAccess(resolveAccess(config)),
      tokens,
      clock,
    });
  let collectionSubjects: (() => ManagedCollectionReader<Actor>) | undefined;
  function exposeCollectionSubjects(reader: () => ManagedCollectionReader<Actor>) {
    collectionSubjects = reader;
  }
  function subjects(prepareJsonBodies: readonly string[] = []) {
    const app = application(prepareJsonBodies);
    subjectRoutes(app, {
      ...dependencies,
      claimBookDetailAdmission,
      collectionSubjects: () => collectionSubjects?.(),
      clock,
      tokens,
      access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
      checkIntroduction: (subject, target, context) =>
        canCiteIntroduction(
          {
            pool: dependencies.pool,
            access: realmAwareContentAccess(resolveAccess({ actions: actionCatalogue(app), realmRoleReader })),
            tokens,
            clock,
            deadlineNow: communityAmbient.deadlineNow,
          },
          subject,
          target,
          context,
        ),
      viewerActionBindings: () => {
        if (!viewerBindings) throw new ProblemError('dependency_unavailable');
        return viewerBindings;
      },
      ...(dependencies.subjectReading === undefined ? {} : { reading: dependencies.subjectReading }),
    });
    return app;
  }
  function search(app: unknown = application()): ReturnType<typeof searchRoutes> {
    const searched: ReturnType<typeof searchRoutes> = searchRoutes(app, {
      ...dependencies,
      issueBookDetailAdmission,
      collectionWorkClient: workClient,
      tokens,
      clock,
      installedAccess,
      gateAccess: () => resolveAccess({ actions: actionCatalogue(searched), realmRoleReader }),
    });
    return searched;
  }
  function bindReading(readAccess: () => Access) {
    bindHostedReadingPort(
      createNativeHostedReadingPort({
        pool: dependencies.pool,
        tokens,
        clock,
        get access() {
          return readAccess();
        },
        ...(dependencies.content?.disclosureBarrier === undefined
          ? {}
          : { disclosureBarrier: dependencies.content.disclosureBarrier }),
        ...(dependencies.content?.pageDisclosureBarrier === undefined
          ? {}
          : { pageDisclosureBarrier: dependencies.content.pageDisclosureBarrier }),
      }),
    );
  }
  function viewerResources(permissions: ViewerActionResources) {
    const mountedViewerResources = new Map<string, ViewerActionResource>([
      ...subjectViewerActionResources(),
      ...permissions,
      ['semantic.context', contextViewerActionResource],
      ['access.account', accountViewerActionResource],
      ['library.collection', collectionViewerActionResource],
      ...communityHttp.viewerResources,
      ['semantic.zone', zoneViewerActionResource],
    ]);
    for (const [type, resource] of dependencies.viewerActionResources ?? []) {
      if (mountedViewerResources.has(type)) throw new Error(`${type}: duplicate viewer actions registration`);
      mountedViewerResources.set(type, resource);
    }

    return mountedViewerResources;
  }
  function seal(
    app: Parameters<typeof bindKernelActionCatalogue>[0],
    actions: AccessConfig['actions'],
    mountedViewerResources: ViewerActionResources,
    bindings: ViewerActionBindings,
  ) {
    viewerBindings = bindings;
    for (const [type, resource] of mountedViewerResources) {
      const actions = new Set([
        resource.readAction,
        ...(viewerBindings.get(type) ?? []).flatMap(viewerActionBindingActions),
      ]);
      if (actions.size > 64)
        throw new Error(`${type}: viewer actions exceed 64 candidate actions or 256 operation bindings`);
    }
    const consentedScopeCount = accessActionCatalogue(actions).size;
    if (consentedScopeCount > MAX_CONSENTED_SCOPES)
      throw new Error(
        `Kernel action catalogue has ${consentedScopeCount} actions; consented scope bound is ${MAX_CONSENTED_SCOPES}`,
      );
    composedActions = actions;
    bindKernelActionCatalogue(app, actions);
    assertInternalActionDeclarations(actions);
    assertDeclaredResourceTypes(app, dependencies.resourceRoles, actions);
    dependencies.onAccessReady?.(resolveAccess({ actions, realmRoleReader }), {
      resources: mountedViewerResources,
      bindings: viewerBindings,
    });
  }
  return {
    clock,
    sourceClock,
    workClient,
    tokens,
    contentRuntime,
    zoneContent: { media: zoneMedia, books: zoneBookContent },
    communityAmbient,
    communityHttp,
    resolveAccess,
    composedAccess() {
      if (!composedActions) throw new KernelAccessCompositionError();
      return resolveAccess({ actions: composedActions, realmRoleReader });
    },
    realmRoleReader,
    subjects,
    exposeCollectionSubjects,
    search,
    bindReading,
    viewerResources,
    seal,
  };
}
