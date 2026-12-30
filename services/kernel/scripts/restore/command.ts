import {
  AuthRestoreAdmissionError,
  createPostgresAuthRestoreDatabaseOwner,
  openAuthRestoreOperator,
  readAuthRestoreCheckpoint,
  resumeAuthRestore,
  readyToSeal,
  verifyRecoveryImage,
} from '@rezics/auth';
import type { Pool } from 'pg';
import { createAuthErasureLiveBindings } from '../../src/access/auth-erasure-live.ts';
import { createAuthErasureObligationBindings } from '../../src/access/auth-erasure-obligations.ts';
import { enableMainErasureReceiving } from '../../src/access/main-erasure.ts';
import { reconcileRestoredMain } from '../../src/access/main-recovery.ts';
import { verifyPlatformDecisions } from '../../src/access/main-authority.ts';
import { verifyMainDatabase } from '../../src/command/main-stage.ts';
import { hasUnsettledMain } from '../../src/command/main-reconciliation.ts';
import { initializeRestoredHome } from '../../src/access/restore-erasure.ts';
import { createAuthHistoryProofBindings } from '../../src/access/shared-history-auth.ts';
import { configureReceiptKeys, readReceiptKeyRing } from '../../src/command/receipt-key.ts';
import { composeLibraryDomain } from '../../src/composition/library.ts';
import { installNativeHistoryPreload } from '../../src/composition/preload.ts';
import { createPool } from '../../src/database/pool.ts';
import { initializeEventTypes } from '../../src/events/catalogue.ts';
import { installHistoryRegistry } from '../../src/history/adapters/installed.ts';
import { createCollectionKindConsentReceiver } from '../../src/library/collection-kind-consent.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import { capture } from './capture.ts';
import { openEvidence, readPublicKey, requireEvidence, type RecoveryEvidence } from './evidence.ts';
import { receivingPorts, restoreParticipants } from './participants.ts';
import { verifyVaultRevocation } from './revocation.ts';

type Operator = Awaited<ReturnType<typeof openAuthRestoreOperator>>;
type Checkpoint = Awaited<ReturnType<Operator['checkpoint']>>;
type Stores = { auth: Pool; tail: Pool; main: Pool; platform: Pool };
type Operation = 'replay' | 'admit' | 'rehearse' | 'prove';

function input(key: string) {
  const value = process.env[key];
  requireEvidence(value);
  return value;
}

function connect(key: string, readonly = false) {
  const url = new URL(input(key));
  requireEvidence(
    (url.protocol === 'postgresql:' || url.protocol === 'postgres:') &&
      url.pathname.length > 1 &&
      (url.hostname || url.searchParams.get('host')) &&
      !url.searchParams.has('options'),
  );
  url.searchParams.set(
    'options',
    '-c timezone=UTC -c datestyle=ISO,YMD -c statement_timeout=5000 -c lock_timeout=500 -c idle_in_transaction_session_timeout=5000' +
      (readonly ? ' -c default_transaction_read_only=on' : ''),
  );
  return createPool(url.toString(), { max: 4, connectionTimeoutMillis: 3000 });
}

function report(state: string, row?: Checkpoint | null, reason?: string) {
  const detail = row && {
    cutId: row.cutId,
    freezeRequest: row.freezeRequest,
    generation: row.generation,
    source: row.cursor,
    verified: row.verified,
    live: row.live,
    main: row.mainPartition,
    coverage: row.covered,
    nativePending: row.nativePending,
    closurePending: row.closurePending,
    sealed: row.sealed,
    ownersVerified: row.ownersVerified,
    admission: row.admission,
  };
  console.log(JSON.stringify({ state, reason, ...detail }));
  if (state === 'pending') process.exitCode = 2;
}

async function preflight({ auth, tail, main, platform }: Stores, evidence: RecoveryEvidence) {
  const { plan, hash } = evidence;
  const owner = createPostgresAuthRestoreDatabaseOwner({
    image: plan.auth,
    tail: plan.tail,
    tailDatabase: tail,
    planDigest: hash,
  });
  const result = await owner.verifyRestoredDatabase({
    database: auth,
    generation: plan.auth.incarnation,
    deadline: Date.now() + 10000,
  });
  if ('pending' in result) throw new AuthRestoreAdmissionError(result.pending);
  await verifyRecoveryImage(platform, plan.platform, Date.now() + 5000);
  await verifyRecoveryImage(main, plan.main, Date.now() + 5000);
  if (plan.revocations.kind === 'exercise') await verifyVaultRevocation(platform, plan.revocations.receipt);
  return owner;
}

async function frozenMain(main: Pool, platform: Pool, deadline: number) {
  await verifyMainDatabase(main, deadline);
  const state = await verifyPlatformDecisions(platform, deadline);
  return !state.pending && !(await hasUnsettledMain(main, deadline));
}

async function drive(
  command: Operation,
  steps: number,
  stores: Stores,
  evidence: RecoveryEvidence,
  owner: Awaited<ReturnType<typeof preflight>>,
  cleanup: { work?: WorkClient; operator?: Operator },
) {
  const { plan } = evidence;
  const { main, platform, auth } = stores;
  const exercise = command === 'rehearse' || command === 'prove';
  const frozen = command === 'prove' || command === 'admit';
  requireEvidence(exercise === (plan.revocations.kind === 'exercise'));
  installNativeHistoryPreload();
  initializeEventTypes();
  composeLibraryDomain({ pool: main });
  let remaining = steps;
  // A prepared transaction can hide the very command that must precede a
  // deletion. Never start lifecycle replay on a partially settled pair.
  if (frozen && !(await frozenMain(main, platform, Date.now() + 5000)))
    return report('pending', null, 'main-decision-pending');
  if (!frozen) {
    await resumeAuthRestore(auth, plan.auth.incarnation, evidence.hash);
    while ((await reconcileRestoredMain(main, platform, Date.now() + 5000)).state !== 'complete') {
      if (--remaining === 0) return report('pending', null, 'main-decision-pending');
    }
    await enableMainErasureReceiving(platform, Date.now() + 5000);
    cleanup.work = await createWorkClient(main.options.connectionString!, main, { preserveSchedules: true });
  }
  const ports = createAuthHistoryProofBindings(platform, () => cleanup.operator?.producer);
  const participants = restoreParticipants(
    main,
    platform,
    evidence,
    ports,
    cleanup.work
      ? {
          client: cleanup.work,
          main: await installHistoryRegistry(main, 'main'),
          platform: await installHistoryRegistry(platform, 'platform'),
        }
      : undefined,
  );
  const operator = (cleanup.operator = await openAuthRestoreOperator(
    auth,
    {
      kind: 'RESTORED',
      generation: plan.auth.incarnation,
      databaseOwner: owner,
      receiving: receivingPorts(platform, ports, plan, 'platform'),
      proofs: ports,
      obligations: createAuthErasureObligationBindings(platform),
      live: (receiver) => createAuthErasureLiveBindings(platform, receiver),
      ...(cleanup.work
        ? { kindConsentReceiver: createCollectionKindConsentReceiver({ pool: main, workClient: cleanup.work }) }
        : {}),
    },
    { erase: evidence.email },
    frozen ? 'frozen' : 'replay',
  ));
  if (!frozen) {
    let reason: string = 'native-replay-pending';
    while (remaining-- > 0) {
      const native = await operator.reconcile();
      reason = native.pending;
      const checkpoint = await operator.checkpoint();
      if (checkpoint.nativePending || checkpoint.closurePending)
        await participants.background(await operator.nextBackground());
      if (checkpoint.mainPartition < 4096 && (await participants.home(checkpoint.mainPartition, Date.now() + 5000)))
        await operator.checkpointMain(checkpoint.mainPartition);
      if (checkpoint.closurePending) {
        try {
          const task = await operator.nextOwner(Date.now() + 5000);
          if (task) {
            const digest = await participants.advance(operator.cutId, task, Date.now() + 10000);
            if (digest) await operator.closeOwner(task, digest, Date.now() + 5000);
            else reason = 'participant-pending';
          }
        } catch (error) {
          // A missing receiver receipt must not pin the head of the owner queue.
          // A present but malformed or untrusted record rejects the invocation.
          if (error instanceof AuthRestoreAdmissionError) reason = error.code;
          else if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') reason = 'custody-record-pending';
          else throw error;
        }
      }
      const after = await operator.checkpoint();
      if (readyToSeal(after)) return report('awaiting-freeze', await operator.requestFreeze());
    }
    return report('pending', await operator.checkpoint(), reason);
  }

  const request = (await operator.checkpoint()).freezeRequest;
  requireEvidence(request);
  const seal = await evidence.seal(operator.cutId, request);
  while (remaining-- > 0) {
    const row = await operator.checkpoint();
    if (!readyToSeal(row) || row.freezeRequest !== request) return report('pending', row, 'replay-required');
    const deadline = Math.min(seal.record.expiresAt, Date.now() + 10000);
    requireEvidence(Date.now() < deadline);
    if (row.seal !== seal.hash || row.sealed < 4096) {
      const partition = row.seal === seal.hash ? row.sealed : 0;
      if (!(await participants.frozenHome(partition, deadline)))
        return report('pending', row, 'main-lifecycle-pending');
      await operator.verifyHome(seal.hash, deadline);
      continue;
    }
    if (
      !(await operator.verifyOwner(seal.hash, deadline, (task, digest) =>
        participants.verify(operator.cutId, task, digest, deadline),
      ))
    )
      continue;
    if (!(await frozenMain(main, platform, deadline))) return report('pending', row, 'main-decision-pending');
    await preflight(stores, evidence);
    requireEvidence((await evidence.seal(operator.cutId, request)).hash === seal.hash);
    if (plan.revocations.kind === 'exercise') {
      requireEvidence(command === 'prove' && seal.record.exercise);
      await operator.verifyExercise(seal.record.exercise, plan.revocations.deletion);
      return report('rehearsed', await operator.checkpoint());
    }
    requireEvidence(command === 'admit');
    await operator.admit(seal.hash, seal.record.expiresAt);
    const after = await operator.checkpoint();
    requireEvidence(after.admission === seal.hash);
    return report('admitted', after);
  }
  return report('pending', await operator.checkpoint(), 'verification-in-progress');
}

/** No default service URL. Capture is separate from any recovery target. */
export async function restore(args: string[]) {
  const [command, size] = args;
  requireEvidence(command && args.length <= 2 && (size === undefined || /^[1-9][0-9]{0,5}$/.test(size)));
  const steps = Number(size ?? 1);
  requireEvidence(steps <= 100000);
  if (command === 'prepare-exercise') {
    const route = routeOf(input('RESTORE_FIRST_ERASURE_ID'));
    requireEvidence(route !== null);
    const source = connect('RESTORE_EXERCISE_OWNER_URL');
    try {
      for (let step = 0; step < steps; step++) {
        if (await initializeRestoredHome(source, partitionOf(route), Date.now() + 5000)) return report('prepared');
      }
      return report('pending', null, 'source-home-initializing');
    } finally {
      await source.end();
    }
  }
  const directory = input('RESTORE_EVIDENCE_DIR');
  const ring = readReceiptKeyRing();
  if (command === 'capture-grant' || command === 'capture-active' || command === 'capture-revoke') {
    requireEvidence(size === undefined);
    const source = connect('RESTORE_SOURCE_URL', true);
    try {
      configureReceiptKeys(source, ring);
      await capture(command, source, directory, input);
      report('captured');
    } finally {
      await source.end();
    }
    return;
  }
  requireEvidence(
    command === 'verify' ||
      command === 'status' ||
      command === 'replay' ||
      command === 'admit' ||
      command === 'rehearse' ||
      command === 'prove',
  );
  if (command === 'verify' || command === 'status') requireEvidence(size === undefined);
  const evidence = await openEvidence(
    directory,
    await readPublicKey(input('RESTORE_RECOVERY_PUBLIC_KEY_FILE')),
    await readPublicKey(input('RESTORE_CUSTODY_PUBLIC_KEY_FILE')),
    input('RESTORE_PLAN_SHA256'),
  );
  const pools = new Set<Pool>();
  const open = (key: string, readonly = false) => {
    const pool = connect(key, readonly);
    pools.add(pool);
    return pool;
  };
  const cleanup: { work?: WorkClient; operator?: Operator } = {};
  try {
    const main = open('RESTORE_MAIN_URL');
    const platform = open('RESTORE_PLATFORM_URL');
    const auth = open('RESTORE_AUTH_URL');
    const tail = open('RESTORE_TAIL_URL', true);
    configureReceiptKeys(main, ring);
    configureReceiptKeys(platform, ring);
    const stores = { main, platform, auth, tail };
    const owner = await preflight(stores, evidence);
    if (command === 'verify') return report('verified');
    const row = await readAuthRestoreCheckpoint(auth, evidence.plan.auth.incarnation, evidence.hash);
    if (command === 'status' || row?.admission) {
      if (row?.admission)
        requireEvidence(
          evidence.plan.revocations.kind === 'ledger' &&
            (command === 'status' || command === 'admit') &&
            row.admission === row.seal &&
            row.sealed === 4096 &&
            row.ownersVerified &&
            readyToSeal(row),
        );
      return report(row?.admission ? 'admitted' : row ? 'pending' : 'unstarted', row);
    }
    if (command === 'admit' || command === 'prove') {
      requireEvidence(row && readyToSeal(row) && row.freezeRequest);
      await evidence.seal(row.cutId, row.freezeRequest);
    }
    try {
      await drive(command, steps, stores, evidence, owner, cleanup);
    } finally {
      if (cleanup.operator) pools.delete(auth);
    }
  } catch (error) {
    if (error instanceof AuthRestoreAdmissionError) return report('pending', null, error.code);
    throw error;
  } finally {
    try {
      await cleanup.operator?.stop();
    } finally {
      try {
        await cleanup.work?.close();
      } finally {
        await Promise.all([...pools].map((pool) => pool.end()));
      }
    }
  }
}
