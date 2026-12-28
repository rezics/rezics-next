import { createWorkApplication } from '../work/application/index.ts';
import { bindWorkApplication, createNativeWorkPorts, ensureNativeWorkApplication } from '../work/adapters/index.ts';
import { createWorkerAuthorization } from '../work/authorization.ts';
import type { WorkApplication, WorkModule as ContractModule } from '../work/contract/index.ts';
import type { ComposedWork, WorkModule, WorkOptions } from '../work/registry.ts';
import { systemClock } from '../clock.ts';

let composed: WorkApplication | undefined;

/** Ordinary createKernel/server/worker composition binds the native Work adapters. */
export function composeWorkApplication(): WorkApplication {
  if (composed) return composed;
  composed = bindWorkApplication(createWorkApplication(createNativeWorkPorts()));
  return composed;
}

export function composedWorkApplication(): WorkApplication {
  return composed ?? composeWorkApplication();
}

/** Registration owns the process-global SDK once. Pools and clients belong to the caller. */
export async function composeWork(modules: readonly WorkModule[], options: WorkOptions): Promise<ComposedWork> {
  const { pool, client, receiptKeys } = options;
  const env = options.env ?? process.env;
  const clock = options.clock ?? systemClock;
  return (await ensureNativeWorkApplication().compose(modules as unknown as readonly ContractModule[], {
    databaseUrl: options.databaseUrl,
    pool,
    client,
    env,
    ...(options.drainOriginals ? { drainOriginals: true } : {}),
    clock,
    ...(options.executorId === undefined ? {} : { executorId: options.executorId }),
    createAuthorization: () =>
      createWorkerAuthorization({
        pool,
        client,
        env,
        clock,
        ...(receiptKeys === undefined ? {} : { receiptKeys }),
      }),
  })) as ComposedWork;
}
