import type { GameStorageAction, GameStorageReview } from '@rezics/launcher-contract';
import { activeTask, type LocalTask } from '../shared/task-hub';
import type { RegisteredAutomationHandler, AutomationPorts } from './automation-types';
import { transferPlan } from './game-transfers';
import { record, reviewRevision, text } from './rpc-values';

const storageActions: GameStorageAction[] = ['move', 'export', 'uninstall', 'unlink', 'cleanup'];

function storageAction(value: unknown) {
  const action = storageActions.find((option) => option === value);
  if (!action) throw new Error('Choose an available game storage action.');
  return action;
}

function bytes(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Use the complete storage review.');
  return value;
}

function confirmedStorage(value: unknown): GameStorageReview {
  const fields = record(value);
  return {
    instanceId: text(fields.instanceId),
    title: text(fields.title, 256),
    action: storageAction(fields.action),
    source: text(fields.source, 32_767),
    revision: reviewRevision(fields.revision, 'game storage'),
    allocatedBytes: bytes(fields.allocatedBytes),
    ...(fields.destination !== undefined && {
      destination: text(fields.destination, 32_767),
      copyBytes: bytes(fields.copyBytes),
    }),
  };
}

function gameTask(task: LocalTask) {
  return task.kind === 'game-install' || task.kind === 'game-repair';
}

function queue(tasks: AutomationPorts['tasks']) {
  const snapshot = tasks.snapshot();
  return {
    revision: snapshot.revision,
    persistent: snapshot.persistent,
    ...snapshot.transfers,
    tasks: snapshot.tasks.filter(gameTask),
  };
}

export const gameCommands = {
  'verify-game-files': {
    input: 'text',
    argument: 'instance-id',
    description:
      'Check the installed release and recovery files offline. The result includes missing, changed and blocked counts with up to five example paths. No repair or launch.',
    async run(core, argument, signal) {
      return { value: await core.verifyOpenSourceGame(text(argument), { signal }) };
    },
  },
  'review-game-storage': {
    input: 'json',
    description:
      'Review local storage by instanceId and action (' +
      storageActions.join(', ') +
      '). Include a selected absolute directory when choosing a destination. This scans files without changing them.',
    async run(core, argument, signal) {
      const { instanceId, action, directory } = record(argument);
      signal?.throwIfAborted();
      return {
        value: await core.reviewGameStorage(
          text(instanceId),
          storageAction(action),
          directory === undefined ? undefined : text(directory, 32_767),
        ),
      };
    },
  },
  'apply-game-storage': {
    input: 'json',
    description:
      'Apply the complete confirmed review-game-storage result, including paths and revision. Uninstall only removes verified release files.',
    async run(core, argument, signal) {
      const review = confirmedStorage(argument);
      signal?.throwIfAborted();
      await core.applyGameStorage(review);
      const { instanceId, action } = review;
      const removed = action === 'unlink' || action === 'uninstall';
      return {
        value: { instanceId, action, status: 'applied' },
        ...(action !== 'export' && { installedChanged: true }),
        ...(removed && { archivedInstanceIds: [instanceId] }),
      };
    },
  },
  'game-download-queue': {
    input: 'none',
    description:
      'Read the game transfer plan, effective rate and window, ordered game tasks and recent outcomes on this host.',
    async run(_core, _argument, _signal, { tasks }) {
      return { value: queue(tasks) };
    },
  },
  'set-game-transfer-plan': {
    input: 'json',
    description:
      'Set limitKiB, playingKiB, fromHour, untilHour and parallel (1 or 2) for this profile. Zero rates add no cap. Equal local hours allow downloads all day.',
    async run(_core, argument, signal, { tasks }) {
      signal?.throwIfAborted();
      tasks.setGameTransferPlan(transferPlan(argument));
      return { value: queue(tasks) };
    },
  },
  'prioritize-game-download': {
    input: 'text',
    argument: 'task-id',
    runningHost: true,
    description: 'Move this queued game to the first available game slot without stopping active work.',
    async run(_core, argument, signal, { tasks }) {
      signal?.throwIfAborted();
      tasks.prioritizeGameDownload(text(argument, 36));
      return { value: queue(tasks) };
    },
  },
  'pause-game-download': {
    input: 'text',
    argument: 'task-id',
    runningHost: true,
    description:
      'Request a stop before publication for a single queued or running game transfer. Review retained bytes before resuming.',
    async run(_core, argument, signal, { tasks }) {
      signal?.throwIfAborted();
      const id = text(argument, 36);
      const task = queue(tasks).tasks.find((item) => item.id === id);
      if (!task || !activeTask(task) || !tasks.cancel(id))
        throw new Error('Choose a queued or running game transfer before publication.');
      return { value: { id, status: 'requested' } };
    },
  },
} satisfies Record<string, RegisteredAutomationHandler>;
