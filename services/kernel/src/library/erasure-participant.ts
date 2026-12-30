import { ERASURE_PARTICIPANTS } from '../access/contract/erasure.ts';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { withConnection } from '../database/pool.ts';
import type { NativeEffect } from '../events/effects.ts';
import { readHistoryOwnerCoverage, verifyHistoryOwnerCoverage } from '../history/application/index.ts';
import { partitionOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { acknowledgeErasure } from './access-port.ts';
import { purgeAccountFactsPage } from './account-fact-purge.ts';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';
import { purgeCollectionPublicationEpisodes } from './collection-publication-episodes.ts';
import { erasureEvent } from './erasure-event.ts';
import { admitFollowCountErasure, purgeFollowCountsPage } from './erasure-follow-counts.ts';
import { advanceErasureGraphPage } from './erasure-graph-page.ts';
import { initialGraphCheckpoint, runOwnedGraphSegment, type GraphCheckpoint } from './erasure-owned-work.ts';
import { releaseForeignLibrarySourceWriterGuard } from './identity-foreign-source-writer-guard-release.ts';
import admit from './erasure-admit.sql';
import assessments from './erasure-assessments.sql';
import claim from './erasure-claim.sql';
import closure from './erasure-closure.sql';
import entryHistory from './erasure-entry-history.sql';
import finish from './erasure-finish.sql';
import lock from './erasure-lock.sql';
import maintenanceRoots from './erasure-maintenance-roots.sql';
import maintenanceScratch from './erasure-maintenance-scratch.sql';
import placement from './erasure-placement.sql';
import probe from './erasure-probe.sql';
import copied from './erasure-remote-probe.sql';
import save from './erasure-save.sql';
import scope from './erasure-scope.sql';
import shelfComplete from './erasure-shelf-complete.sql';
import shelfSeal from './erasure-shelf-seal.sql';
import statistics from './erasure-statistics.sql';
import statisticsRoots from './erasure-statistics-roots.sql';
import workspaceChildren from './erasure-workspace-children.sql';
import workspaceOwner from './erasure-workspace-owner.sql';
import workspaceRoles from './erasure-workspace-roles.sql';
import tombstone from './shelf-maintenance-tombstone.sql';

const TOMBSTONED = 'com.rezics.access.account-tombstoned.v1';
const facts = ['entry', 'copy', 'follow', 'geo_subscription'] as const;
const phases = [
  'inspect', 'guard', 'counts', 'publication', 'entryHistory', 'facts', 'graph',
  'workspaceChildren', 'workspaceOwner', 'workspaceRoles', 'maintenanceScratch',
  'maintenanceRoots', 'statistics', 'assessments', 'statisticsRoots', 'verify',
] as const;
type Checkpoint = {
  phase: (typeof phases)[number];
  factKind: number;
  graph: GraphCheckpoint;
};
const initial = (): Checkpoint => ({ phase: 'inspect', factKind: 0, graph: initialGraphCheckpoint() });
type Job = {
  route: number;
  accountId: string;
  version: number;
  at: string;
  applicable: boolean;
  attempt: string;
  checkpoint: Checkpoint;
};

const admitLibraryErasure: NativeEffect['admit'] = async (client, event) => {
  const match = /^urn:rezics:log:([0-9]+)\.([1-9][0-9]*)$/.exec(event.source);
  if (event.type !== TOMBSTONED || !event.subject || !match || !/^[0-9]{19}$/.test(event.sequence))
    throw new TypeError('Invalid Library tombstone envelope');
  const route = requireRoute(event.subject);
  const key = { route, account_id: event.subject };
  if (
    Number(match[1]) !== partitionOf(route) ||
    !(await tombstone.run(client, {
      ...key,
      partition: partitionOf(route),
      position: BigInt(event.sequence),
      event_id: event.id,
      event_epoch: Number(match[2]),
      data: jsonParameter(event.data),
      time: event.time,
    }))
  ) throw new Error('Library erasure requires the committed original tombstone');
  const current = await scope.run(client, key);
  if (current?.version !== 1 || !ERASURE_PARTICIPANTS[1].includes('library'))
    throw new Error('Unsupported Library erasure participant version');
  if (current.outcome !== null) return;
  await admitFollowCountErasure(client, event);
  await admit.run(client, { ...key, checkpoint: jsonParameter(initial()), applicable: false });
};

function address(job: Job) {
  return { route: job.route, account_id: job.accountId, attempt: job.attempt, at: job.at, version: job.version };
}

async function requireCurrent(tx: CommandTransaction, job: Job) {
  const key = address(job);
  const current = await scope.run(tx, key);
  if (!current || current.version !== job.version || current.outcome !== null)
    throw new Error('Library erasure lost its pending barrier');
  const locked = await lock.run(tx, key);
  if (!locked || locked.applicable !== job.applicable) throw new Error('Library erasure claim changed');
}

async function stores(tx: CommandTransaction, job: Job) {
  const key = address(job);
  const owner = await probe.run(tx, key);
  const roles = await copied.run(tx, key);
  return owner[0]?.store ?? roles[0]?.store ?? null;
}

async function inspect(tx: CommandTransaction, job: Job) {
  await requireCurrent(tx, job);
  if (!(await placement.run(tx, {}))) return { gap: 'partition_coverage', remaining: false };
  const remaining = await stores(tx, job);
  if (remaining !== null) return { gap: remaining, remaining: true };
  const pending = await closure.run(tx, address(job));
  return { gap: pending[0]?.gap ?? null, remaining: false };
}

type ErasureContext = Pick<WorkContext, 'pool' | 'env' | 'clock' | 'client' | 'getAuthorization'>;

async function verify(context: ErasureContext, job: Job) {
  const { pool } = context;
  const { accountId, route: accountRoute, version, at } = job;
  const barrier = { accountId, accountRoute, version, at };
  const status = (await runCommand(
    pool,
    { maintenance: true, partition: partitionOf(accountRoute), deadline: workStepDeadline() },
    async (tx) => noEffect(await inspect(tx, job)),
  )).value;
  if (status.gap !== null) return status;
  const history = await readHistoryOwnerCoverage({ pool }, barrier, 'library', { deadline: workStepDeadline() });
  if (history.state === 'pending') return { gap: 'shared_history', remaining: false };
  // The ACK owns its own account transaction. Reopen all native and shared proofs
  // under the Access barrier lock, then retire the private checkpoint atomically.
  await acknowledgeErasure(
    {
      pool,
      deadline: workStepDeadline(),
      async verify(tx) {
        if (
          (await inspect(tx, job)).gap !== null ||
          !(await verifyHistoryOwnerCoverage(tx, barrier, 'library', history.coverage)) ||
          !(await shelfComplete.run(tx, address(job))) ||
          !(await finish.run(tx, address(job)))
        ) throw new Error('Library erasure evidence changed during acknowledgement');
      },
    },
    { accountId, participant: 'library', outcome: job.applicable || history.applicable ? 'erased' : 'none' },
  );
  return null;
}

/** The job owns only scheduling and a fixed cursor. A lost checkpoint repeats a
 * first-remaining page. A changed claim cannot publish an old cursor or ACK. */
async function advance(context: ErasureContext, job: Job) {
  const { accountId, route, checkpoint } = job;
  const { pool } = context;
  const options = () => ({ maintenance: true as const, partition: partitionOf(route), deadline: workStepDeadline() });
  const key = address(job);
  const phase = checkpoint.phase;
  const index = phases.indexOf(phase);
  if (index < 0 || requireRoute(accountId) !== route || job.version !== 1)
    throw new Error('Invalid native Library erasure checkpoint');
  let next = checkpoint;
  let applicable = job.applicable;
  let gap: string | null = null;
  let done = false;
  if (phase === 'inspect') {
    // Capture applicability in the same commit as the first mutation. A crash
    // must not turn a real shelf that contained only controls into an empty owner.
    await runCommand(pool, options(), async (tx) => {
      await requireCurrent(tx, job);
      if (!(await placement.run(tx, {}))) {
        await save.run(tx, { ...key, applicable, gap: 'partition_coverage', checkpoint: jsonParameter(checkpoint) });
      } else {
        const found = await stores(tx, job);
        await shelfSeal.run(tx, key);
        await save.run(tx, {
          ...key, applicable: applicable || found !== null, gap: null,
          checkpoint: jsonParameter({ ...checkpoint, phase: 'guard' }),
        });
      }
      return noEffect(null);
    });
    return;
  }
  if (phase === 'verify') {
    const status = await verify(context, job);
    if (status === null) return;
    gap = status.gap;
    if (status.remaining) {
      applicable = true;
      next = initial();
    }
  } else if (phase === 'guard') {
    done = (await releaseForeignLibrarySourceWriterGuard(context, accountId, 'erasure')) !== 'waiting';
    if (!done) gap = 'identity_writer_guard';
  } else if (phase === 'counts') {
    const page = await purgeFollowCountsPage(context, accountId);
    applicable ||= page.examined > 0;
    done = page.complete;
  } else if (phase === 'publication') {
    const page = (await runCommand(pool, options(), async (tx) => {
      await requireCurrent(tx, job);
      const value = await purgeCollectionPublicationEpisodes(tx, { accountId, limit: 100 });
      return value.removed ? { value, events: [erasureEvent()] } : noEffect(value);
    })).value;
    applicable ||= page.removed > 0;
    done = page.exhausted;
  } else if (phase === 'facts') {
    const kind = facts[checkpoint.factKind];
    if (!kind) throw new Error('Invalid Library erasure fact cursor');
    const page = (await purgeAccountFactsPage({ pool }, { accountId, kind, after: null, limit: 100 })).value;
    applicable ||= page.removed > 0;
    if (page.exhausted) next = { ...checkpoint, factKind: checkpoint.factKind + 1 };
    done = next.factKind === facts.length;
  } else if (phase === 'graph') {
    const result = await runOwnedGraphSegment(accountId, 0, checkpoint.graph, (input) =>
      advanceErasureGraphPage(context, input),
    );
    applicable ||= result.stats.removed > 0;
    next = { ...checkpoint, graph: result.exhausted ? initialGraphCheckpoint() : result.cursor };
    done = result.exhausted;
  } else {
    // Placement is part of the authority to examine copied roles on other homes.
    const page = (await runCommand<{ applicable: boolean; done: boolean } | null>(pool, options(), async (tx) => {
      await requireCurrent(tx, job);
      if (!(await placement.run(tx, {}))) return noEffect(null);
      const queries = {
        entryHistory, workspaceChildren, workspaceOwner, workspaceRoles, maintenanceScratch,
        maintenanceRoots, statistics, assessments, statisticsRoots,
      };
      const rows = await queries[phase].run(tx, key);
      const value = { applicable: rows.length > 0, done: rows.length === 0 };
      return rows.length ? { value, events: [erasureEvent()] } : noEffect(value);
    })).value;
    if (!page) gap = 'partition_coverage';
    else {
      done = page.done;
      applicable ||= page.applicable;
    }
  }
  if (done) next = { ...next, phase: phases[index + 1]! };
  await runCommand(pool, options(), async (tx) => {
    await requireCurrent(tx, job);
    await save.run(tx, { ...key, applicable, gap, checkpoint: jsonParameter(next) });
    return noEffect(null);
  });
}

export async function advanceLibraryErasure(context: ErasureContext) {
  const job = await withConnection(context.pool, (client) => claim.run(client, {}));
  if (!job) return false;
  if (!job.attempt) throw new Error('Missing Library erasure attempt');
  await advance(context, { ...job, attempt: job.attempt, checkpoint: job.checkpoint as unknown as Checkpoint });
  return true;
}

export function registerLibraryErasure(context: WorkContext): void {
  if (!context.addNativeEffects) throw new Error('Library erasure requires committed native effect delivery');
  context.addNativeEffects([
    { name: 'library_account_erasure', types: [TOMBSTONED], delivery: 'native', admit: admitLibraryErasure },
  ]);
  context.addService(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: Promise<void>;
    const tick = () => {
      running = advanceLibraryErasure(context)
        .catch(() => {
          console.error('Native Library erasure page failed. The due job remains eligible for recovery.');
          return false;
        })
        .then((active) => {
          if (!stopped) timer = setTimeout(tick, active ? 25 : 250);
        });
    };
    tick();
    return {
      async stop() {
        stopped = true;
        if (timer) clearTimeout(timer);
        await running;
      },
    };
  });
}
