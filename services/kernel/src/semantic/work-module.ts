import { registerDefinitionCatalogueWork } from './register.ts';
import {
  contextDirectoryEffect,
  populateContextDirectory,
  registerContextDirectoryWork,
} from './context-application.ts';
import { relayConcurrencyForPool, startRelays } from '../events/relays.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import type { Pool } from 'pg';
import type { IdentityEpochParticipantPorts } from './contract/identity-epoch-ports.ts';
import type { NativeSemanticDomain } from './adapters/native-domain.ts';
import { bindDefaultSemanticDomain, registerSemanticDomain } from './adapters/registry.ts';
import {
  runIdentityEpochBootstrapBatch,
  identityBootstrapIdle,
  identityBootstrapWake,
} from './identity-epoch-bootstrap.ts';
import {
  IDENTITY_EPOCH_BOOTSTRAP,
  IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED,
  IDENTITY_EPOCH_ADMITTED,
  IDENTITY_EPOCH_HOME_AVAILABLE,
  IDENTITY_RATING_REPAIR_CONTINUATION,
  SUBJECT_MERGED,
  SUBJECT_REVISED,
  LINKS_MOVING,
} from './events.ts';
import { wakeIdentityEpochAdmissionWaiters } from './identity-epoch-admission.ts';
import { registerIdentityEpochCoordinator, resumeIdentityEpochJob } from './identity-epoch-coordinator.ts';
import { continueIdentityRatingRepair } from './identity-rating-repair-producer.ts';
import { runCommand } from '../command/command.ts';
import { createAccess } from '../access/factory.ts';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import roles from '../access/resource-roles.json';
import { createSubjectPagePublication } from './subject-page-publication.ts';
import { createSubjectPagePublicationRelay } from './subject-page-publication-relay.ts';
import { createBookCardPublicationEffect } from './book-card-publication-store.ts';
import { registerBookCardPublicationWork } from './book-card-publication-work.ts';
import { createSemanticCopyWorkEvidencePort } from '../search/composition.ts';
import { registerSubjectPagePublicationWork } from './publication-work.ts';
import { contextRelationRepair, linkProjection, LINKS_CONSUMER } from './links.ts';
import { importCatalogueLinkRelayObservers } from './import-catalogue-link-trace.ts';
import { installIdentityEpochBootstrap } from './identity-epoch-bootstrap-install.ts';
import { synchronizeAccountAgent } from '../access/account-agent-effect.ts';
import type { SearchNativePorts } from '../search/composition.ts';
import type { CloudEvent } from '../events/log.ts';
import { beginSemanticErasure, createSemanticLocatorEffect, SEMANTIC_ERASURE_SCHEDULED } from './account-erasure.ts';
import { registerSemanticErasureWork } from './account-erasure-work.ts';

import { registerRecordRetentionWork } from './retention-work.ts';
import { registerIdentityScopedObservationWork } from './identity-scoped-observations.ts';
import { providerReviewProjection, registerProviderReviewWork } from './provider-review-queue.ts';
import {
  createCanonicalGenerationSource,
  createCanonicalGenerationWakeEffect,
  resumeCanonicalGenerationDelivery,
  type EmptyCanonicalReceiver,
} from './canonical-generation-delivery.ts';

// Content binds the native canonical rebuild into its declared effects.
export {
  deliverCanonicalGenerationEvent,
  readCanonicalGenerationDeliveryPage,
  resumeCanonicalGenerationDelivery,
  type CanonicalGenerationDelivery,
  type CanonicalGenerationReceiver,
} from './canonical-generation-delivery.ts';
export { CANONICAL_GENERATION_COMMITTED } from './events.ts';

const ACCOUNT_TOMBSTONED = 'com.rezics.access.account-tombstoned.v1';

/** Synchronize the account-agent label and close the real local participant fence from the native tombstone.
 * The scheduled local workflow performs owned cleanup; shared custody and final acknowledgement remain separate.
 */
export function createSemanticErasureEffect(pool: Parameters<typeof synchronizeAccountAgent>[0]) {
  return {
    name: 'semantic_erasure',
    types: [ACCOUNT_TOMBSTONED],
    async run(event: CloudEvent) {
      const accountId = (event.data as { accountId?: unknown } | null)?.accountId;
      if (typeof accountId !== 'string') throw new TypeError('Invalid account tombstone event');
      await synchronizeAccountAgent(pool, accountId);
      await beginSemanticErasure(pool, accountId);
    },
  };
}

/** Process composition supplies the domain or the fixed identity participants. Null leaves identity unavailable. */
export type SemanticIdentityParticipantComposer = (context: WorkContext) => IdentityEpochParticipantPorts<Pool> | null;
export type SemanticDomainComposer = (
  context: WorkContext,
  searchNativePorts?: SearchNativePorts,
) => IdentityEpochParticipantPorts<Pool> | NativeSemanticDomain | null;

type SearchNativePortsComposer = () => SearchNativePorts | Promise<SearchNativePorts>;

function installedDomain(composed: IdentityEpochParticipantPorts<Pool> | NativeSemanticDomain | null): {
  participants: IdentityEpochParticipantPorts<Pool> | null;
  domain: NativeSemanticDomain | null;
} {
  if (!composed) return { participants: null, domain: null };
  if ('items' in composed) return { participants: composed.ports.identityEpoch, domain: composed };
  return { participants: composed, domain: null };
}

/** Native relation projection shares the worker pool and registered service lifecycle. */
export function createSemanticWorkModule(
  composeParticipants: SemanticDomainComposer,
  composeSearchNativePorts?: SearchNativePortsComposer,
  coverEmpty?: EmptyCanonicalReceiver,
): WorkModule {
  return {
    name: 'semantic',
    async register(context) {
      const searchNativePorts = await composeSearchNativePorts?.();
      // Establish the writer cut before DBOS can resume an old bootstrap delivery.
      if (!context.drainOriginals) await installIdentityEpochBootstrap(context.pool);
      const config = readMembershipWorkConfig(context.env);
      const publicReads = new Set(['subject:read', 'definitions:read', 'presentation:read']);
      // Public reads need declarations even when no resource role grants them.
      const names = new Set([...publicReads, ...Object.values(roles.roles).flat()]);
      const actions = new Map([...names].map((action) => [action, { anonymous: publicReads.has(action) }]));
      const access = createAccess({ actions, auth: config.auth, clock: context.clock });
      const binding = { pool: context.pool, access, clock: context.clock, routeKey: config.routeKey };
      const bookCardEvidence = createSemanticCopyWorkEvidencePort();
      const publication = createSubjectPagePublication(binding);
      const relay = createSubjectPagePublicationRelay(binding);
      registerSubjectPagePublicationWork(context, publication);
      registerDefinitionCatalogueWork(context);
      const scheduleErasure = registerSemanticErasureWork(context);
      await registerRecordRetentionWork(context);
      await registerBookCardPublicationWork(context, binding, bookCardEvidence);
      await registerIdentityScopedObservationWork(context);
      registerProviderReviewWork(context);
      const { participants, domain } = installedDomain(composeParticipants(context, searchNativePorts));
      registerSemanticDomain(context.pool, domain);
      if (domain) bindDefaultSemanticDomain(domain);
      registerIdentityEpochCoordinator(context, participants, domain?.ports.searchCurrentness.prepareCanonicalWriter);
      await registerContextDirectoryWork(context);
      const bootstrapWakeTypes = [
        IDENTITY_EPOCH_BOOTSTRAP,
        IDENTITY_EPOCH_BOOTSTRAP_SCHEDULED,
        SUBJECT_MERGED,
        SUBJECT_REVISED,
        LINKS_MOVING,
        'com.rezics.subject.created.v1',
      ];
      const wakeBootstrap = () => runIdentityEpochBootstrapBatch(context.pool);
      context.addEffects([
        createBookCardPublicationEffect(binding, bookCardEvidence),
        createCanonicalGenerationWakeEffect(context.pool, coverEmpty),
        contextDirectoryEffect(context.pool, context.clock),
        createSemanticErasureEffect(context.pool),
        createSemanticLocatorEffect(context.pool),
        {
          name: 'semantic_erasure_local',
          types: [SEMANTIC_ERASURE_SCHEDULED],
          async run(event) {
            const accountId = (event.data as { accountId: string }).accountId;
            await scheduleErasure(accountId);
          },
        },
        {
          name: 'identity_rating_repair_continuation',
          types: [IDENTITY_RATING_REPAIR_CONTINUATION],
          run: async (event) => {
            const data = event.data as {
              partition: number;
              voterPartition: number;
              obligationId: string;
              kind: 'prepare' | 'drain';
              originals: string[];
            };
            await continueIdentityRatingRepair(context.pool, data);
          },
        },
        {
          name: 'identity_epoch_admission_wake',
          types: [IDENTITY_EPOCH_HOME_AVAILABLE],
          run: async (event) => {
            const data = event.data as { partition: number; after: string };
            await wakeIdentityEpochAdmissionWaiters(context.pool, data.partition, data.after);
          },
        },
        {
          name: 'identity_epoch_admission',
          queue: 'governance',
          types: [IDENTITY_EPOCH_ADMITTED],
          run: async (event) => {
            const data = event.data as { jobId: string; epoch: string };
            await resumeIdentityEpochJob(context.pool, { jobId: data.jobId, epoch: BigInt(data.epoch) });
          },
        },
        {
          name: 'identity_epoch_bootstrap',
          types: bootstrapWakeTypes,
          run: wakeBootstrap,
          coordinateInput: { types: bootstrapWakeTypes, run: wakeBootstrap, idleAtAdmission: identityBootstrapIdle },
        },
      ]);
      context.addService(async () => {
        await resumeCanonicalGenerationDelivery(context.pool, undefined, coverEmpty);
        await populateContextDirectory(context.pool, context.clock);
        await runCommand(context.pool, { partition: 0 }, async () => ({
          value: null,
          // Four bounded wake chains share the existing effect registration and queue limits.
          events: Array.from({ length: 4 }, (_, partition) => identityBootstrapWake(partition, 1n)),
        }));
        return startRelays(
          context.pool,
          [
            // Both consumers drain under this same pause and stop boundary.
            linkProjection(context.pool, contextRelationRepair(context.pool, config.routeKey), {
              repairSteps: 8,
              receivePageDependencies: true,
            }),
            providerReviewProjection(context.pool),
            relay,
          ],
          { concurrency: relayConcurrencyForPool(context.pool), ...importCatalogueLinkRelayObservers(LINKS_CONSUMER) },
        );
      });
      context.addService(() => createCanonicalGenerationSource(context.pool, coverEmpty).start());
    },
  };
}
