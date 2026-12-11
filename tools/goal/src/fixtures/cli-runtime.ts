import { run } from '../cli.ts';
import { join } from 'node:path';
import { openDb } from '../db.ts';
import type { IntegrationRuntime } from '../integration-cli.ts';

export function createIntegrationRuntime(): IntegrationRuntime {
  const stateDirectory = process.env.FAKE_GOAL_STATE!;
  const mainCheckout = process.env.FAKE_GOAL_MAIN!;
  return {
    db: openDb(join(stateDirectory, process.env.FAKE_GOAL_DATABASE ?? 'state.sqlite')),
    mainCheckout,
    stateDirectory,
    worktreeRoot: join(stateDirectory, 'trees'),
    managerSocket: join(stateDirectory, 'manager.sock'),
    hostSweepIntervalMs: Number(process.env.FAKE_GOAL_HOST_SWEEP_MS ?? 60_000),
    supermanager: 'supermanager',
    fence: {
      assertCurrent() {},
      commitMerge(_ref, merge) {
        return merge();
      },
    },
    sink: { onGateOutcome() {} },
    landing(task) {
      return { taskId: task, attempt: 1, branch: task, worktree: '', declaredPaths: ['**'], gate: ['true'] };
    },
  };
}

if (import.meta.main) process.exit(await run(Bun.argv.slice(2), createIntegrationRuntime));
