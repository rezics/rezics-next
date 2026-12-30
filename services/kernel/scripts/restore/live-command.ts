import { readLiveAuthSource, verifyLiveAuthInstallation } from '@rezics/auth';
import canonicalize from 'canonicalize';
import { writeFile } from 'node:fs/promises';
import type { Pool } from 'pg';
import { createAuthErasureObligationBindings } from '../../src/access/auth-erasure-obligations.ts';
import { stageLiveReceiving, verifyLiveAccessInstallation } from '../../src/access/live-receiving.ts';
import { initializeRestoredHome } from '../../src/access/restore-erasure.ts';
import { installRestoreCustody, installRestoreReceiving } from '../../src/access/restore-receiving.ts';
import { createAuthHistoryProofBindings, readAuthNativeConsumption } from '../../src/access/shared-history-auth.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { connect, input } from './connection.ts';
import { readPublicKey, requireEvidence } from './evidence.ts';
import {
  matchesInstallation,
  openLivePlan,
  verifyObservation,
  type LiveObservation,
  type LivePlan,
} from './live-evidence.ts';

type AccessStore = 'platform' | 'main';
type Stores = Record<AccessStore | 'auth', Pool>;
const targets = ['main', 'platform'] as const;

function report(state: string, reason?: string) {
  console.log(JSON.stringify({ state, reason }));
  if (state === 'pending') process.exitCode = 2;
}

async function preflight(stores: Stores, plan: LivePlan, deadline: number) {
  requireEvidence(Date.now() < deadline && (await verifyLiveAuthInstallation(stores.auth, plan.auth)));
  for (const store of targets) {
    requireEvidence(await verifyLiveAccessInstallation(stores[store], { ...plan[store], deadline }));
  }
  requireEvidence(Date.now() < deadline);
}

async function readControl(pool: Pool, plan: LivePlan, partition: number, deadline: number) {
  const binding = await createAuthHistoryProofBindings(pool).readAuthReceivingControl({
    partition,
    restoreGeneration: plan.auth.incarnation,
    deadline,
  });
  if (binding) requireEvidence(matchesInstallation(plan, binding, partition));
  return binding;
}

async function provision(stores: Stores, plan: LivePlan, partition: number, deadline: number) {
  const generation = plan.auth.incarnation;
  for (const store of targets) {
    const pool = stores[store];
    if (!(await initializeRestoredHome(pool, partition, deadline))) return false;
  }
  // An already active half must agree before installing the other half.
  // Never strand a fresh peer on a different immutable writer fence.
  for (const store of targets) await readControl(stores[store], plan, partition, deadline);
  // Commit the initial quarantine on both homes first. A different active
  // generation can be replaced only under isolated recovery.
  for (const store of targets) {
    requireEvidence(
      await stageLiveReceiving(stores[store], {
        partition,
        generation,
        accessIncarnation: plan[store].incarnation,
        deadline,
      }),
    );
  }
  for (const store of targets) {
    await preflight(stores, plan, deadline);
    requireEvidence(
      await installRestoreReceiving(stores[store], {
        partition,
        generation,
        receivingIncarnation: generation,
        databaseIdentity: plan.auth.systemIdentifier + '/' + plan.auth.database,
        ownerInstallation: plan.ownerInstallation,
        writerFence: plan.writerFence,
        accessIncarnation: plan[store].incarnation,
        deadline,
      }),
    );
  }
  return true;
}

async function observe(
  stores: Stores,
  plan: LivePlan,
  partition: number,
  accountId: string,
  deadline: number,
): Promise<LiveObservation | null> {
  const platformBinding = await readControl(stores.platform, plan, partition, deadline);
  const mainBinding = await readControl(stores.main, plan, partition, deadline);
  if (!platformBinding || !mainBinding) return null;
  const original = await createAuthErasureObligationBindings(stores.platform).readAuthErasureObligation({
    accountId,
    deadline,
  });
  const projection = await createAuthErasureObligationBindings(stores.main).readAuthErasureObligation({
    accountId,
    deadline,
  });
  if (original.state !== 'ready' || projection.state !== 'ready') return null;
  const { obligation } = original;
  const mainOrdinal = projection.obligation.ordinal;
  requireEvidence(canonicalize(projection.obligation) === canonicalize({ ...obligation, ordinal: mainOrdinal }));
  const source = await readLiveAuthSource(stores.auth, { obligation, binding: platformBinding, deadline });
  if (!source) return null;
  const { at, version, receiptId } = obligation;
  const expected = { accountId, version, at, receiptId, continuationId: source.continuationId };
  for (const store of targets) {
    if (!(await readAuthNativeConsumption(stores[store], expected))) return null;
  }
  requireEvidence(Date.now() < deadline);
  return { obligation, mainOrdinal, platformBinding, mainBinding, ...source };
}

/** One explicit partition or one original per invocation. The ordinary
 * receiving workers own registration, publication, transfer and ACKs. */
export async function liveReceiving(args: string[]) {
  const [command, home] = args;
  requireEvidence(
    command === 'verify' ||
      command === 'install' ||
      command === 'status' ||
      command === 'capture' ||
      command === 'custody',
  );
  const byHome = command === 'install' || command === 'status';
  requireEvidence(byHome ? args.length === 2 && home && /^(0|[1-9][0-9]{0,3})$/.test(home) : args.length === 1);
  const evidence = await openLivePlan(
    input('LIVE_RECEIVING_PLAN_FILE'),
    input('LIVE_RECEIVING_PLAN_SHA256'),
    await readPublicKey(input('LIVE_RECEIVING_RECOVERY_PUBLIC_KEY_FILE')),
    await readPublicKey(input('LIVE_RECEIVING_CUSTODY_PUBLIC_KEY_FILE')),
  );
  const { plan, select } = evidence;
  const record = command === 'custody' ? await evidence.readCustody(input('LIVE_RECEIVING_CUSTODY_FILE')) : null;
  const accountId = record
    ? record.obligation.accountId
    : command === 'capture'
      ? input('LIVE_RECEIVING_ACCOUNT_ID')
      : undefined;
  const route = accountId === undefined ? null : routeOf(accountId);
  requireEvidence(accountId === undefined || route !== null);
  const partition = byHome ? Number(home) : route === null ? plan.firstPartition : partitionOf(route);
  const deadline = select(partition);
  const pools: Pool[] = [];
  function open(key: string, readonly = false) {
    const pool = connect(key, readonly);
    pools.push(pool);
    return pool;
  }
  try {
    const stores = {
      auth: open('LIVE_RECEIVING_AUTH_READER_URL', true),
      platform: open('LIVE_RECEIVING_PLATFORM_OWNER_URL'),
      main: open('LIVE_RECEIVING_MAIN_OWNER_URL'),
    };
    await preflight(stores, plan, deadline);
    if (command === 'verify') return report('verified');
    if (byHome) {
      if (command === 'install' && !(await provision(stores, plan, partition, deadline)))
        return report('pending', 'source-initializing');
      for (const store of targets) {
        if (!(await readControl(stores[store], plan, partition, deadline)))
          return report('pending', 'control-unavailable');
      }
      await preflight(stores, plan, deadline);
      return report('controls-installed');
    }
    requireEvidence(accountId);
    const observation = await observe(stores, plan, partition, accountId, deadline);
    if (!observation) return report('pending', 'native-source-unavailable');
    if (command === 'capture') {
      await preflight(stores, plan, deadline);
      await writeFile(
        input('LIVE_RECEIVING_OBSERVATION_FILE'),
        JSON.stringify({ planDigest: evidence.hash, ...observation }) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
      return report('captured');
    }
    requireEvidence(record);
    verifyObservation(record, observation);
    const { version, at } = observation.obligation;
    // Publish no receipt here. Install Main first so a crash before the
    // Platform write cannot unblock the Platform publisher prematurely.
    for (const store of targets) {
      await preflight(stores, plan, deadline);
      requireEvidence(
        await installRestoreCustody(stores[store], {
          barrier: { accountId, version, at },
          deadline,
          binding: store === 'platform' ? observation.platformBinding : observation.mainBinding,
          physicalClosure: record.physicalClosure,
          receivingClosure: record.receivingClosure,
          accessIncarnation: plan[store].incarnation,
        }),
      );
    }
    await preflight(stores, plan, deadline);
    return report('custody-installed');
  } finally {
    await Promise.all(pools.map((pool) => pool.end()));
  }
}
