import type { AuthRestoreOwnerTask } from '@rezics/auth';
import type { AuthReceivingClosurePorts } from '@rezics/auth-contract';
import type { Pool } from 'pg';
import canonicalize from 'canonicalize';
import { advanceErasureCompletion } from '../../src/access/erasure.ts';
import { advanceDueErasure } from '../../src/access/erasure-dispatch.ts';
import { lockSharedHistoryProof } from '../../src/access/erasure-history.ts';
import { advanceMainLifecycle, readMainLifecycle } from '../../src/access/main-lifecycle.ts';
import lifecycleCheckpoint from '../../src/access/main-lifecycle-checkpoint.sql';
import { withManagementReadConnection } from '../../src/access/management-read-connection.ts';
import { nativeSourceQuery } from '../../src/database/native-source-query.ts';
import { MAIN_ERASURE_OWNERS } from '../../src/access/main-erasure-contract.ts';
import { readMainErasureEvidence, receiveMainErasureEvidence } from '../../src/access/main-erasure.ts';
import {
  acknowledgeRestoredAuth,
  advanceRestoredAccess,
  initializeRestoredHome,
  verifyRestoredAccess,
  verifyRestoredErasure,
} from '../../src/access/restore-erasure.ts';
import { installRestoreCustody, installRestoreReceiving } from '../../src/access/restore-receiving.ts';
import {
  createAuthHistoryProofBindings,
  mirrorRestoredAuthClosure,
  prepareCurrentAuthReceivingClosure,
} from '../../src/access/shared-history-auth.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { systemClock } from '../../src/clock.ts';
import { createPlatformErasureStep } from '../../src/composition/platform-erasure.ts';
import { advanceDueAccountCopy } from '../../src/history/adapters/account-copy-work.ts';
import { advanceInstalledHistoryCoverage } from '../../src/history/adapters/installed.ts';
import { advanceDueLibraryResourceHistory } from '../../src/history/adapters/library-resource-history-work.ts';
import { advanceDueSemanticLinkHistory } from '../../src/history/adapters/semantic-link-history-work.ts';
import { advanceHistoryAcknowledgement } from '../../src/history/adapters/shared-history.ts';
import { advanceSelectedHistoryOriginal } from '../../src/history/adapters/work.ts';
import { advanceCommerceErasure } from '../../src/commerce/erasure-participant.ts';
import { advanceHistoryFamilyCoverage } from '../../src/history/adapters/family-coverage.ts';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../../src/history/application/index.ts';
import {
  HISTORY_PRODUCER_FAMILIES,
  type HistoryProducerFamily,
  type HistoryRegistry,
} from '../../src/history/contract/index.ts';
import { advanceLibraryErasure } from '../../src/library/erasure-participant.ts';
import { advanceImportsErasure } from '../../src/imports/erasure.ts';
import { createRatingRecoverySteps } from '../../src/rating/work-module.ts';
import { acknowledgeSearchErasure, stepSearchErasure } from '../../src/search/erasure.ts';
import { beginSemanticErasure, stepSemanticErasure } from '../../src/semantic/account-erasure.ts';
import type { WorkClient } from '../../src/work/client.ts';
import { createWorkerAuthorization } from '../../src/work/authorization.ts';
import type { RecoveryEvidence, RecoveryPlan } from './evidence.ts';

type Ports = ReturnType<typeof createAuthHistoryProofBindings>;

export function receivingPorts(
  pool: Pool,
  ports: Ports,
  plan: RecoveryPlan,
  store: 'platform' | 'main',
): AuthReceivingClosurePorts {
  const generation = plan.auth.incarnation;
  const databaseIdentity = plan.auth.systemIdentifier + '/' + plan.auth.database;
  return {
    ...ports,
    async invalidateAuthReceivingClosure(input) {
      if (input.restoreGeneration !== generation || !(await ports.invalidateAuthReceivingClosure(input))) return false;
      return installRestoreReceiving(pool, {
        generation,
        databaseIdentity,
        receivingIncarnation: generation,
        accessIncarnation: plan[store].incarnation,
        partition: input.partition,
        deadline: input.deadline,
        ownerInstallation: plan.ownerInstallation,
        writerFence: plan.writerFence,
      });
    },
    async readAuthReceivingControl(input) {
      const current = await ports.readAuthReceivingControl(input);
      return current?.restoreGeneration === generation &&
        current.databaseIdentity === databaseIdentity &&
        current.receivingIncarnation === generation &&
        current.ownerInstallation === plan.ownerInstallation &&
        current.writerFence === plan.writerFence
        ? current
        : null;
    },
  };
}

function barrierOf({ obligation: { accountId, version, at } }: AuthRestoreOwnerTask) {
  return { accountId, version, at };
}

async function verifyCoverage(
  pool: Pool,
  task: AuthRestoreOwnerTask,
  families: readonly HistoryProducerFamily[],
  outcome: 'erased' | 'none' | undefined,
  deadline: number,
) {
  if (!outcome) return false;
  const barrier = { ...barrierOf(task), accountRoute: task.obligation.route };
  const proofs = [];
  for (const family of families) {
    const result = await readHistoryOwnerCoverage({ pool }, barrier, family, { deadline });
    if (result.state !== 'complete') return false;
    proofs.push({ family, coverage: result.coverage });
  }
  const result = await runCommand(
    pool,
    { maintenance: true, partition: task.binding.partition, deadline },
    async (tx) => {
      for (const { family, coverage } of proofs) {
        if (!(await verifyHistoryOwnerCoverage(tx, barrier, family, coverage))) return noEffect(false);
      }
      const aggregate = await lockSharedHistoryProof(tx, barrier, 'complete');
      return noEffect(aggregate.state === 'complete' && aggregate.outcome === outcome);
    },
  );
  return result.value;
}

/** One bounded owner call per turn. No executor, external writer or fabricated
 * substitute receipt. Workflow-only owners must supply their own real ACKs. */
async function advanceParticipant(
  main: Pool,
  platform: Pool,
  task: AuthRestoreOwnerTask,
  deadline: number,
  families: readonly HistoryProducerFamily[],
) {
  const { accountId, route } = task.obligation;
  const barrier = { ...barrierOf(task), accountRoute: route };
  const index = Number((BigInt(task.turn) / 2n) % BigInt(families.length + 8));
  if (index === 0) return advanceRestoredAccess(platform, accountId);
  if (index === 1) return advanceCommerceErasure(main, accountId);
  if (index === 2) {
    await beginSemanticErasure(main, accountId);
    return stepSemanticErasure(main, accountId);
  }
  if (index === 3) {
    const result = await stepSearchErasure(main, accountId, {}, { deadline });
    if (result.state === 'complete') await acknowledgeSearchErasure(main, accountId, { deadline });
    return result.state;
  }
  if (index === 4) return advanceErasureCompletion({ pool: main }, accountId);
  if (index === 5) return advanceErasureCompletion({ pool: platform }, accountId);
  if (index === 6) return advanceHistoryFamilyCoverage({ pool: platform }, barrier, 'access');
  if (index === 7) return advanceRestoredAccess(main, accountId);
  return advanceHistoryFamilyCoverage({ pool: main }, barrier, families[index - 8]!);
}

export function restoreParticipants(
  main: Pool,
  platform: Pool,
  evidence: RecoveryEvidence,
  platformPorts: Ports,
  maintenance?: { client: WorkClient; platformClient: WorkClient; main: HistoryRegistry; platform: HistoryRegistry },
) {
  const { plan } = evidence;
  // Never inherit live provider endpoints, consent credentials or unrelated
  // database URLs from the operator environment.
  const env = Object.freeze({
    KERNEL_ROUTE_KEY: process.env.RESTORE_ROUTE_KEY,
    KERNEL_SESSION_KEYS: process.env.RESTORE_SESSION_KEYS,
    KERNEL_RECEIPT_KEYS: process.env.KERNEL_RECEIPT_KEYS,
    AUTH_ISSUER: process.env.RESTORE_AUTH_ISSUER,
    AUTH_AUDIENCE: process.env.RESTORE_AUTH_AUDIENCE,
    AUTH_JWKS_URL: process.env.RESTORE_AUTH_JWKS_URL,
  });
  const advancePlatform =
    maintenance &&
    createPlatformErasureStep({
      pool: platform,
      registry: maintenance.platform,
      client: maintenance.platformClient,
      env,
    });
  // Borrow only the isolated counter. An absent credential cannot substitute
  // for a completed participant, and frozen verification runs no page.
  const rating =
    maintenance && process.env.RESTORE_RATING_COUNTER_SECRET
      ? createRatingRecoverySteps(main, { KERNEL_RATING_COUNTER_SECRET: process.env.RESTORE_RATING_COUNTER_SECRET })
      : undefined;
  let authorization: ReturnType<typeof createWorkerAuthorization> | undefined;
  const mainPorts = receivingPorts(main, createAuthHistoryProofBindings(main), plan, 'main');
  const generation = plan.auth.incarnation;
  const read = (partition: number, deadline: number) =>
    advanceMainLifecycle(main, partition, (request, limit) => readMainLifecycle(platform, request, limit), deadline);
  async function installMainHome(partition: number, deadline: number) {
    const input = { partition, restoreGeneration: generation, deadline };
    return (
      (await initializeRestoredHome(main, partition, deadline)) &&
      (await mainPorts.invalidateAuthReceivingClosure(input)) &&
      !!(await mainPorts.readAuthReceivingControl(input))
    );
  }
  async function verify(cutId: string, task: AuthRestoreOwnerTask, digest: string, deadline: number) {
    const barrier = barrierOf(task);
    const { route, accountId, minimumAuthnEpoch, receiptId } = task.obligation;
    const input = { partition: task.binding.partition, restoreGeneration: generation, deadline };
    if (
      canonicalize(await platformPorts.readAuthReceivingControl(input)) !== canonicalize(task.binding) ||
      !(await mainPorts.readAuthReceivingControl(input))
    )
      return false;
    const custody = await evidence.closure(cutId, task.obligation, task.binding.controlRevision);
    if (custody.hash !== digest) return false;
    const {
      record: { participants, mainRevision },
    } = await evidence.participants(accountId, digest);
    const original = await readMainErasureEvidence(main, { ...barrier, route }, deadline);
    if (
      !original ||
      original.revision !== mainRevision ||
      original.lateItems ||
      original.minimumAuthnEpoch !== minimumAuthnEpoch ||
      original.receiptId !== receiptId ||
      !MAIN_ERASURE_OWNERS.every((owner) => {
        const native = original.outcomes[owner];
        const key = owner === 'shared-history' ? 'main-shared-history' : owner;
        return (
          native.outcome === participants[key]?.outcome &&
          native.retained.every((item) => Object.hasOwn(native.resolutions, item.store))
        );
      })
    )
      return false;
    if (!(await prepareCurrentAuthReceivingClosure({ pool: main }, barrier, { deadline }))) return false;
    if (
      !(await verifyRestoredAccess(main, task.obligation, deadline)) ||
      !(await verifyRestoredErasure(platform, task.obligation, participants, original, deadline))
    )
      return false;
    return (
      (await verifyCoverage(
        platform,
        task,
        maintenance ? [...maintenance.platform.requiredFamilies] : ['access'],
        participants['shared-history']?.outcome,
        deadline,
      )) &&
      (await verifyCoverage(
        main,
        task,
        maintenance ? [...maintenance.main.requiredFamilies] : HISTORY_PRODUCER_FAMILIES,
        participants['main-shared-history']?.outcome,
        deadline,
      ))
    );
  }

  return {
    async background(turn: bigint) {
      if (!maintenance || !advancePlatform) throw new Error('Restore maintenance unavailable');
      // The original worker's private ports select due work. A crash cannot
      // keep the next invocation on the same absent producer or consumer.
      if (turn % 2n === 1n) return advancePlatform(turn / 2n);
      const context = { pool: main, client: maintenance.client, env, clock: systemClock };
      switch (Number((turn / 2n) % (rating ? 13n : 10n))) {
        case 0:
          return advanceInstalledHistoryCoverage(main, maintenance.main);
        case 1:
          return advanceDueErasure(main, 'native');
        case 2:
          return advanceLibraryErasure({
            ...context,
            getAuthorization: () => (authorization ??= createWorkerAuthorization(context)),
          });
        case 3:
          return advanceSelectedHistoryOriginal({ ...context, registry: maintenance.main });
        case 4:
          return advanceHistoryAcknowledgement(main, maintenance.main);
        case 5:
          return advanceDueErasure(main, 'coordinator');
        case 6:
          return advanceDueAccountCopy(main, maintenance.main, systemClock);
        case 7:
          return advanceDueLibraryResourceHistory(main, maintenance.main, systemClock);
        case 8:
          return advanceDueSemanticLinkHistory(main, maintenance.main);
        case 9:
          return advanceImportsErasure(main);
        case 10:
          return rating!.delivery();
        case 11:
          return rating!.terminal();
        default:
          return rating!.erasure();
      }
    },
    async home(partition: number, deadline: number) {
      if ((await read(partition, deadline)).more) return false;
      return installMainHome(partition, deadline);
    },
    async frozenHome(partition: number, deadline: number) {
      const control = await mainPorts.readAuthReceivingControl({ partition, restoreGeneration: generation, deadline });
      if (!control) return false;
      const current = await withManagementReadConnection(main, deadline, (client) =>
        nativeSourceQuery(client, lifecycleCheckpoint, { partition_no: partition }),
      );
      if (!current || current.writeState !== 'active' || current.homeEpoch !== control.sourceEpoch) return false;
      const source = await readMainLifecycle(platform, { partition, after: current.revision }, deadline);
      return !source.more && source.rows.length === 0 && (!current.sourceEpoch || source.epoch === current.sourceEpoch);
    },
    verify,
    async advance(cutId: string, task: AuthRestoreOwnerTask, deadline: number) {
      if (!maintenance) throw new Error('Restore maintenance unavailable');
      const { partition } = task.binding;
      if ((await read(partition, deadline)).more || !(await installMainHome(partition, deadline))) return null;
      if (BigInt(task.turn) % 2n === 0n) {
        await advanceParticipant(main, platform, task, deadline, [...maintenance.main.requiredFamilies]);
        return null;
      }
      const { accountId, route } = task.obligation;
      const barrier = barrierOf(task);
      const { record, hash } = await evidence.closure(cutId, task.obligation, task.binding.controlRevision);
      const registration = await mainPorts.registerAuthReceivingClosure({ barrier, deadline });
      if (
        registration.state !== 'bound' ||
        !(await installRestoreCustody(platform, {
          binding: task.binding,
          barrier,
          deadline,
          accessIncarnation: plan.platform.incarnation,
          physicalClosure: record.physicalClosure,
          receivingClosure: record.receivingClosure,
        }))
      )
        return null;
      await platformPorts.recordAuthHistoryCompletion(barrier);
      if (
        !(await platformPorts.publishAuthReceivingClosure({
          barrier,
          nativeObligationId: task.nativeObligationId,
          deadline,
        }))
      )
        return null;
      if (
        !(await mirrorRestoredAuthClosure(platform, main, {
          barrier,
          platformBinding: task.binding,
          mainBinding: registration.binding,
          mainIncarnation: plan.main.incarnation,
          nativeObligationId: task.nativeObligationId,
          deadline,
        }))
      )
        return null;
      if (!(await acknowledgeRestoredAuth(platform, barrier, task.applicable ? 'erased' : 'none', deadline)))
        return null;
      const original = await readMainErasureEvidence(main, { ...barrier, route }, deadline);
      if (!original) return null;
      await receiveMainErasureEvidence(platform, original, deadline);
      await advanceErasureCompletion({ pool: platform }, accountId);
      return (await verify(cutId, task, hash, deadline)) ? hash : null;
    },
  };
}
