import { readFirstPostTrialConfig, type FirstPostTrialConfig } from './incentive/trial-config.ts';
import { composeRatingDependencies } from './composition/rating.ts';
import { initializeEventTypes } from './events/catalogue.ts';
import pg from 'pg';
import { accountPoolQueries } from './database/pool.ts';
import type { KernelClock } from './clock.ts';
import {
  ConfigError,
  validateTestPaymentProfilesConfig,
  type TestStripePaymentProfilesConfig,
} from './commerce/config.ts';
import { createWorkClient } from './work/client.ts';
import { bindExecutionContract } from './command/execution-contract.ts';
import { historyExecutionPort } from './history/application/index.ts';
import { workExecutionPort } from './work/selected-runtime.ts';
import { createDiscoveryProducerEntry } from './composition/discovery.ts';
import { createKernelCreditSearchSource, createKernelRuntimeDefaults } from './composition/runtime-defaults.ts';
import { composeSemanticDomain } from './composition/semantic.ts';
import { composeAccessApplication } from './composition/access.ts';
import { composeWork, composeWorkApplication } from './composition/work.ts';
import { composeCommunityApplication } from './composition/community.ts';
import { installNativeHistory } from './composition/history.ts';
import { startContentApplication } from './composition/content.ts';
import { composeLibraryDomain } from './composition/library.ts';
import { createKernelWorkModules } from './composition/work-modules.ts';
import { privateWorkAuth } from './composition/work-auth-transport.ts';
import { installIdentityRatingRepairProducer } from './composition/identity-rating-repair.ts';
import type { WorkModule } from './work/registry.ts';
import { effectsRelay, type EffectsRelayProbe } from './events/effects.ts';
import { observeRelayHealth, relayConcurrencyForPool, startRelays } from './events/relays.ts';
import { publishWorkerHealth, type WorkerStatusTarget } from './composition/worker-health.ts';
import { startRelationService } from './worker-relations.ts';
import { readSearchConfig } from './search/config.ts';
import { RELATION_SUBJECT_BUDGET, type SubjectExecutor } from './search/subject-placement.ts';
import { configureReceiptKeys, readReceiptKeyRing } from './command/receipt-key.ts';
import type { KeyRing } from './tokens/seal.ts';
import { readMainConfig, connectMainAuthority, type MainConfig } from './composition/main-transport.ts';
import { startMainAuthorityWorker } from './composition/main-worker.ts';
import { bindMainAuthority } from './command/main-protocol.ts';
import { verifyMainDatabase } from './command/main-stage.ts';
import type { CurrentConsentReader } from './access/auth-consent.ts';
import type { CommittedSessionRevocationWorkflow } from './access/session-revocation-work.ts';

/** Report each owned drain boundary without changing its failure or settlement order. */
function shutdownPhase(phase: string) {
  const startedAt = performance.now();
  const emit = (state: string) =>
    console.error(
      `worker: startup ${JSON.stringify({ phase, state, utc: new Date().toISOString(), elapsedMs: Math.round(performance.now() - startedAt) })}`,
    );
  return {
    async run<T>(operation: () => T | Promise<T>): Promise<T> {
      emit('starting');
      try {
        const result = await operation();
        emit('ready');
        return result;
      } catch (error) {
        emit('failed');
        throw error;
      }
    },
    runSync<T>(operation: () => T): T {
      emit('starting');
      try {
        const result = operation();
        emit('ready');
        return result;
      } catch (error) {
        emit('failed');
        throw error;
      }
    },
  };
}

export type WorkerConfig = {
  mainAuthority?: MainConfig;
  databaseUrl: string;
  /** Local diagnostics requested by the standalone worker. */
  status?: WorkerStatusTarget;
  executorId?: string;
  poolSize: number;
  /** Included in poolSize. Zero keeps both consumers in the main executor. */
  relationSessions?: number;
  /** Active native workers can run Subject relays beside the relation consumers. */
  subjectPlacement?: 'main' | 'relations';
  drainOriginals?: boolean;
  receiptKeys?: KeyRing;
  /** Trusted service composition only; never read from the environment. */
  clock?: KernelClock;
  /** Trusted composition only. The worker owns and ends the returned runtime pool. */
  kernelPool?: (url: string) => pg.Pool | Promise<pg.Pool>;
  /** An enclosing host may own effects dispatch separately from this executor. */
  effectsRelay?: boolean;
  /** Trusted native diagnostics for one effects partition. */
  effectsRelayProbe?: EffectsRelayProbe;
  /** Supplied by the existing Auth host, directly or through its private worker channel. */
  sessionRevocation?: CommittedSessionRevocationWorkflow;
  /** Native Realm work may read exact current consent through its trusted Auth host. */
  realmConsent?: CurrentConsentReader;
  /** Explicit private trial on a test ledger. */
  firstPostTrial?: FirstPostTrialConfig;
  /** Explicit isolated rail shared with the configured test HTTP host. */
  buyerPaymentMethods?: TestStripePaymentProfilesConfig;
  /** An enclosing worker entry may own signals and channel teardown. */
  handleSignals?: boolean;
  /** The enclosing host closes its own IPC on loss of the Subject executor. */
  onProjectionFailure?: () => void;
};

function relationBudget(total: number, sessions: number) {
  // Retain a receiver checkout in the child and the three SDK checkouts
  // in the parent. No connection is borrowed across executors.
  if (!Number.isInteger(sessions) || (sessions !== 0 && (sessions < 2 || total - sessions < 3)))
    throw new ConfigError('KERNEL_WORKER_RELATION_SESSIONS');
  return sessions;
}

function subjectWorkerConfig(
  placement: string | undefined,
  total: number,
  reserved: number,
  drain: boolean,
  env: Readonly<Record<string, string | undefined>>,
) {
  if (placement === undefined || placement === 'main') return;
  if (placement !== 'relations') throw new ConfigError('KERNEL_WORKER_SUBJECT_PLACEMENT');
  if (drain) return;
  const search = readSearchConfig(env);
  if (!search || total !== RELATION_SUBJECT_BUDGET.total || reserved !== RELATION_SUBJECT_BUDGET.reserved)
    throw new ConfigError('KERNEL_WORKER_SUBJECT_PLACEMENT');
  return { url: search.url, prefix: search.prefix };
}

export function readWorkerConfig(env: NodeJS.ProcessEnv): WorkerConfig {
  const receiptKeys = readReceiptKeyRing(env);
  const databaseUrl = env.DATABASE_URL;
  const mainAuthority = readMainConfig(env);
  try {
    const url = new URL(databaseUrl ?? '');
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
      throw new Error();
    }
  } catch {
    throw new ConfigError('DATABASE_URL');
  }
  const size = env.KERNEL_WORKER_POOL_SIZE ?? '10';
  // The SDK retains LISTEN and a background-job lock while its jobs need a third checkout.
  if (!/^\d+$/.test(size) || Number(size) < 3 || Number(size) > 100) {
    throw new ConfigError('KERNEL_WORKER_POOL_SIZE');
  }
  const mode = env.KERNEL_WORKER_MODE ?? 'active';
  if (mode !== 'active' && mode !== 'drain-originals') throw new ConfigError('KERNEL_WORKER_MODE');
  const reserved = env.KERNEL_WORKER_RELATION_SESSIONS ?? '0';
  if (!/^\d+$/.test(reserved)) throw new ConfigError('KERNEL_WORKER_RELATION_SESSIONS');
  const relationSessions = relationBudget(Number(size), Number(reserved));
  const placement = env.KERNEL_WORKER_SUBJECT_PLACEMENT;
  subjectWorkerConfig(placement, Number(size), relationSessions, mode === 'drain-originals', env);
  let executorId = env.KERNEL_EXECUTOR_ID;
  if (executorId !== undefined) {
    if (!/^[A-Za-z0-9_.:-]{1,255}$/.test(executorId)) throw new ConfigError('KERNEL_EXECUTOR_ID');
  } else if (env.NOMAD_JOB_NAME !== undefined || env.NOMAD_ALLOC_INDEX !== undefined) {
    if (env.NOMAD_JOB_NAME !== undefined && !/^[A-Za-z0-9_.-]{1,200}$/.test(env.NOMAD_JOB_NAME)) {
      throw new ConfigError('NOMAD_JOB_NAME');
    }
    if (env.NOMAD_ALLOC_INDEX !== undefined && !/^\d{1,10}$/.test(env.NOMAD_ALLOC_INDEX)) {
      throw new ConfigError('NOMAD_ALLOC_INDEX');
    }
    if (env.NOMAD_JOB_NAME === undefined) throw new ConfigError('NOMAD_JOB_NAME');
    if (env.NOMAD_ALLOC_INDEX === undefined) throw new ConfigError('NOMAD_ALLOC_INDEX');
    executorId = `${env.NOMAD_JOB_NAME}-${env.NOMAD_ALLOC_INDEX}`;
  }
  const firstPostTrial = readFirstPostTrialConfig(env);
  return {
    databaseUrl: databaseUrl!,
    ...(mainAuthority && { mainAuthority }),
    ...privateWorkAuth(env),
    ...(firstPostTrial === undefined ? {} : { firstPostTrial }),
    poolSize: Number(size),
    ...(relationSessions && { relationSessions }),
    ...(placement === 'relations' && { subjectPlacement: placement }),
    ...(mode === 'drain-originals' ? { drainOriginals: true } : {}),
    ...(receiptKeys === undefined ? {} : { receiptKeys }),
    ...(executorId === undefined ? {} : { executorId }),
  };
}

/** Default worker registrations. Isolated tests may pass a substitute list; Library and Search
 * outcome children decorate this live list instead of importing a second composition. */
export type KernelWorkModuleDecorator = (modules: readonly WorkModule[]) => readonly WorkModule[];

export function workerShutdownDeadline(): number {
  return Date.now() + 5000;
}

export async function startWorker(
  config: WorkerConfig,
  modules?: readonly WorkModule[] | KernelWorkModuleDecorator,
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  if (config.buyerPaymentMethods) validateTestPaymentProfilesConfig(config.buyerPaymentMethods);
  if (!config.kernelPool && (!Number.isInteger(config.poolSize) || config.poolSize < 3 || config.poolSize > 100))
    throw new ConfigError('KERNEL_WORKER_POOL_SIZE');
  const reserved = relationBudget(config.poolSize, config.relationSessions ?? 0);
  const relationSessions = config.drainOriginals ? 0 : reserved;
  const subject = subjectWorkerConfig(config.subjectPlacement, config.poolSize, reserved, !!config.drainOriginals, env);
  // Native composition in the child reads the inherited process environment.
  if (subject && env !== process.env) throw new ConfigError('KERNEL_WORKER_SUBJECT_PLACEMENT');
  let subjectExecutor: SubjectExecutor | undefined;
  let projectionFailed = false;
  // An injected clock, pool or substitute registration cannot be cloned
  // into the standard native executor without losing its semantics.
  if (relationSessions && (config.clock || config.kernelPool || modules !== undefined))
    throw new ConfigError('KERNEL_WORKER_RELATION_SESSIONS');
  composeRatingDependencies();
  composeAccessApplication();
  composeWorkApplication();
  const community = composeCommunityApplication();
  installNativeHistory();
  installIdentityRatingRepairProducer();
  const firstPost = config.firstPostTrial;
  const trial = firstPost
    ? await Promise.all([
        import('./composition/incentive-first-post.ts'),
        import('./achievement/post-observation-work.ts'),
        import('./achievement/catalogue-observation-work.ts'),
      ]).then(([incentive, posts, catalogue]) => [
        incentive.createFirstPostTrialComposition(firstPost).work,
        posts.achievementPostWorkModule(
          ({ pool }) => incentive.createFirstPostClaimReader(pool, firstPost),
          firstPost.credit.node,
        ),
        catalogue.achievementCatalogueWorkModule(firstPost.credit.node),
      ])
    : [];
  const receiptKeys = readReceiptKeyRing(env, config.receiptKeys);
  const content = startContentApplication(config.clock ? { clock: config.clock } : undefined);
  const composed = () => {
    const ordinary = createKernelWorkModules(
      createDiscoveryProducerEntry,
      createKernelRuntimeDefaults,
      composeSemanticDomain,
      {
        fetch: content.application.ambient.fetch,
        now: content.application.ambient.now,
        id: content.application.ambient.id,
      },
      createKernelCreditSearchSource,
      community.ambient,
      undefined,
      config.sessionRevocation,
      config.realmConsent,
      config.buyerPaymentMethods,
      relationSessions
        ? async (routeKey) => {
            const service = await startRelationService(
              {
                databaseUrl: config.databaseUrl,
                sessions: relationSessions,
                ...(config.status && { status: config.status }),
                routeKey,
                receiptKeys,
                ...(subject && { subject }),
              },
              () => {
                projectionFailed = true;
                console.error('Relation service exited unexpectedly');
                process.exitCode = 1;
                void stop(workerShutdownDeadline()).catch(() => console.error('Worker shutdown failed'));
                if (subject) config.onProjectionFailure?.();
              },
            );
            subjectExecutor = service.subject;
            return service;
          }
        : undefined,
      subject
        ? (search) => {
            if (!subjectExecutor || subject.url !== search.url || subject.prefix !== search.prefix)
              throw new Error('Subject placement unavailable');
            return subjectExecutor;
          }
        : undefined,
    );
    return [...ordinary, ...trial];
  };
  initializeEventTypes();
  let pool: pg.Pool;
  try {
    pool = config.kernelPool
      ? await config.kernelPool(config.databaseUrl)
      : accountPoolQueries(
          new pg.Pool({ connectionString: config.databaseUrl, max: config.poolSize - relationSessions }),
        );
  } catch (error) {
    content.stop();
    throw error;
  }
  if (receiptKeys) configureReceiptKeys(pool, receiptKeys);
  pool.on('error', () => {});
  composeLibraryDomain({ pool });
  const status = config.status && publishWorkerHealth(config.status, 'main', observeRelayHealth(pool));
  let client: Awaited<ReturnType<typeof createWorkClient>>;
  let authorityWorker: ReturnType<typeof startMainAuthorityWorker> | undefined;
  try {
    if (config.mainAuthority) {
      await verifyMainDatabase(pool, Date.now() + 3000);
      const service = connectMainAuthority(config.mainAuthority);
      bindMainAuthority(pool, service);
      authorityWorker = startMainAuthorityWorker(pool, service, config.drainOriginals);
    }
    client = await createWorkClient(config.databaseUrl, pool, { preserveSchedules: config.drainOriginals === true });
    bindExecutionContract(client, workExecutionPort(), historyExecutionPort);
  } catch (error) {
    status?.stop();
    content.stop();
    await authorityWorker?.stop();
    await pool.end();
    throw error;
  }
  let resolvedModules: readonly WorkModule[];
  try {
    // Build the default list only after the worker pool/client are prepared. Its Search producer
    // supplier remains lazy until registration and is shared by the Semantic and Search modules.
    resolvedModules =
      modules === undefined ? composed() : typeof modules === 'function' ? modules(composed()) : modules;
  } catch (error) {
    status?.stop();
    try {
      await client.close();
    } finally {
      try {
        content.stop();
      } finally {
        await authorityWorker?.stop();
        await pool.end();
      }
    }
    throw error;
  }
  let work: Awaited<ReturnType<typeof composeWork>> | undefined;
  let relays: ReturnType<typeof startRelays> | undefined;
  let starting: Promise<void> | undefined;
  let stopping: Promise<void> | undefined;
  const stop = (deadline?: number): Promise<void> => {
    return (stopping ??= (async () => {
      status?.stop();
      try {
        // A signal during registration or launch drains the runtime once startup settles.
        await starting?.catch(() => {});
        try {
          await shutdownPhase('shutdown.relays').run(() => relays?.stop());
        } finally {
          if (work) await shutdownPhase('shutdown.work').run(() => work!.shutdown(deadline));
        }
      } finally {
        process.removeListener('SIGINT', signal);
        process.removeListener('SIGTERM', signal);
        try {
          await shutdownPhase('shutdown.client').run(() => client.close());
        } finally {
          try {
            shutdownPhase('shutdown.content').runSync(() => content.stop());
          } finally {
            await authorityWorker?.stop();
            await shutdownPhase('shutdown.pool').run(() => pool.end());
          }
        }
      }
    })());
  };
  const signal = () => {
    void stop(workerShutdownDeadline())
      .then(() => {
        if (import.meta.main) process.exit(0);
      })
      .catch(() => {
        console.error('Worker shutdown failed');
        process.exitCode = 1;
      });
  };
  if (config.handleSignals !== false) {
    process.on('SIGINT', signal);
    process.on('SIGTERM', signal);
  }
  try {
    starting = (async () => {
      // Keep each native service's drain visible inside the runtime shutdown boundary.
      // The wrapper preserves registration order, service operands and reverse settlement.
      const tracedModules = resolvedModules.map((module): WorkModule => ({
        name: module.name,
        register(context) {
          let serviceIndex = 0;
          return module.register({
            ...context,
            addService(start, options) {
              const phase = `service.${module.name}.${serviceIndex++}.stop`;
              context.addService(async () => {
                const service = await start();
                return { ...service, stop: () => shutdownPhase(phase).run(() => service.stop()) };
              }, options);
            },
          });
        },
      }));
      work = await composeWork(tracedModules, { ...config, pool, client, env });
      await work.launch();
      if (!config.drainOriginals && config.effectsRelay !== false) {
        relays = startRelays(pool, [effectsRelay(pool, work.effects, config.effectsRelayProbe)], {
          concurrency: relayConcurrencyForPool(pool),
        });
      }
    })();
    await starting;
    if (projectionFailed) throw new Error('Projection service failed during worker startup');
    if (!stopping) status?.start();
    return { stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

if (import.meta.main) {
  try {
    const file = process.env.REZICS_WORKER_STATUS_FILE;
    const config = readWorkerConfig(process.env);
    if (file) config.status = { file, run: crypto.randomUUID() };
    await startWorker(config);
    if (process.env.REZICS_WORKER_READY_FILE)
      await Bun.write(process.env.REZICS_WORKER_READY_FILE, String(process.pid));
    console.info('Worker ready');
  } catch (error) {
    if (error instanceof ConfigError) console.error(error.message);
    else console.error('Worker startup failed', error);
    process.exitCode = 1;
  }
}
