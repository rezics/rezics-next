import {
  WORKFLOW_RETENTION_BATCH_ATTEMPTS,
  WORKFLOW_RETENTION_BATCH_SIZE,
  WORKFLOW_RETENTION_BATCH_STEP,
  WORKFLOW_RETENTION_MAX_BATCHES,
  WORKFLOW_RETENTION_SCHEDULE,
  WORKFLOW_RETENTION_SCHEDULE_EXPRESSION,
  WORKFLOW_RETENTION_START_STEP,
  WORKFLOW_RETENTION_WORKFLOW,
} from '../contract/bounds.ts';
import { WORK_APPLICATION } from '../contract/vocabulary.ts';
import type {
  RetentionSelectorPort,
  WorkApplicationPorts,
  WorkPool,
  WorkQueueOptions,
  WorkSdkClient,
} from '../contract/index.ts';
import {
  assertRetentionDays,
  clampRetentionBatch,
  freezeWorkflowRetentionStart,
  readWorkflowRetentionConfig,
  retentionSelectionBinds,
} from '../core/index.ts';

// Matches the complete native workflow ID constrained by Content's operation_check4.
// The owner still proves the source and current terminal state under locks.
const authorErasure = /^fx:(?:[0-9]+:){4}content_author_erase_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type Selector = ReturnType<RetentionSelectorPort['create']>;

type Deleter = (ids: readonly string[], descendants: false) => Promise<void>;

export function createRetention(ports: Pick<WorkApplicationPorts, 'sdkRuntime' | 'retentionSelector' | 'now'>) {
  async function runRetentionBatch(
    retentionDays: number,
    now: Date,
    select: Selector,
    applicationName: string,
    deleter: Deleter = (ids, descendants) => ports.sdkRuntime.deleteWorkflows(ids, descendants),
  ): Promise<number> {
    assertRetentionDays(retentionDays);
    const selection = retentionSelectionBinds(now, retentionDays, applicationName);
    const selected = clampRetentionBatch(await select(selection));
    const operations = selected.filter((id) => authorErasure.test(id));
    let ids = selected;
    if (operations.length) {
      if (!select.preserveOperations) throw new TypeError('Retention requires operation terminal evidence');
      const ready = new Set(await select.preserveOperations(operations, applicationName, selection.completedBefore));
      const guarded = new Set(operations);
      ids = selected.filter((id) => !guarded.has(id) || ready.has(id));
    }
    if (ids.length > 0) await deleter(ids, false);
    return ids.length;
  }

  async function runRetentionSweep(
    retentionDays: number,
    now: Date,
    step: (batch: () => Promise<number>) => Promise<number>,
    select: Selector,
    applicationName: string,
    deleter?: Deleter,
  ): Promise<number> {
    const start = freezeWorkflowRetentionStart(retentionDays, now.getTime(), applicationName);
    let deleted = 0;
    for (let batch = 0; batch < WORKFLOW_RETENTION_MAX_BATCHES; batch++) {
      const removed = await step(() =>
        runRetentionBatch(start.retentionDays, new Date(start.now), select, start.applicationName, deleter),
      );
      deleted += removed;
      if (removed < WORKFLOW_RETENTION_BATCH_SIZE) break;
    }
    return deleted;
  }

  return {
    runRetentionBatch,
    runRetentionSweep,
    async registerRetention(context: {
      client: WorkSdkClient;
      env: Readonly<Record<string, string | undefined>>;
      queues: Readonly<Record<string, WorkQueueOptions>>;
      pool: WorkPool;
    }): Promise<void> {
      if (!Object.hasOwn(context.queues, 'maintenance'))
        throw new Error('Workflow retention requires the maintenance queue');
      const { retentionDays } = readWorkflowRetentionConfig(context.env);
      const select = ports.retentionSelector.create(context.pool);
      const applicationName = (context.client as { applicationName?: string }).applicationName ?? WORK_APPLICATION;
      const deleter: Deleter = (ids, descendants) =>
        (context.client as { deleteWorkflows: Deleter }).deleteWorkflows(ids, descendants);
      ports.sdkRuntime.registerWorkflow(
        async () => {
          const start = await ports.sdkRuntime.runStep(
            async () => freezeWorkflowRetentionStart(retentionDays, ports.now(), applicationName),
            { name: WORKFLOW_RETENTION_START_STEP },
          );
          return runRetentionSweep(
            start.retentionDays,
            new Date(start.now),
            (batch) =>
              ports.sdkRuntime.runStep(batch, {
                name: WORKFLOW_RETENTION_BATCH_STEP,
                retriesAllowed: true,
                maxAttempts: WORKFLOW_RETENTION_BATCH_ATTEMPTS,
              }),
            select,
            start.applicationName,
            deleter,
          );
        },
        { name: WORKFLOW_RETENTION_WORKFLOW },
      );
      await ports.sdkRuntime.applySchedules(context.client, [
        {
          scheduleName: WORKFLOW_RETENTION_SCHEDULE,
          workflowName: WORKFLOW_RETENTION_WORKFLOW,
          schedule: WORKFLOW_RETENTION_SCHEDULE_EXPRESSION,
          queueName: 'maintenance',
          cronTimezone: 'UTC',
          automaticBackfill: false,
        },
      ]);
    },
  };
}
