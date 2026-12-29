import type { Instance } from '@rezics/launcher-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import { toast } from '@rezics/ui/toaster';
import { useEffect, useState } from 'react';
import { ManualModJobs, type CollectionApi } from './manual-mod-jobs';
import type { DesktopApi } from '../shared/desktop';
import {
  activeTask,
  retryableRepair,
  taskNames,
  type LocalTask,
  type TaskHubApi,
  type TaskSnapshot,
  type TaskState,
} from '../shared/task-hub';
import { Failure, Pending, useAction } from './actions';

const states: Record<TaskState, string> = {
  queued: 'Queued',
  running: 'In progress',
  cancelling: 'Cancelling',
  committing: 'Finishing',
  completed: 'Completed',
  cancelled: 'Cancelled',
  failed: 'Failed',
  interrupted: 'Interrupted',
};

function notify(title: string, open: () => void) {
  const id: string = toast.add({
    title,
    actionProps: {
      children: 'View tasks',
      onClick() {
        toast.close(id);
        open();
      },
    },
  });
  return id;
}

type TaskApi = TaskHubApi & Pick<DesktopApi, 'onMinecraftPreparation'>;

export function useTaskHub(api: TaskApi, open: () => void) {
  const [snapshot, setSnapshot] = useState<TaskSnapshot>();
  const [error, setError] = useState<string>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let subscribed = true;
    let received = false;
    function receive(next: TaskSnapshot, finished?: LocalTask) {
      if (!subscribed) return;
      received = true;
      setSnapshot((current) => (current && current.revision > next.revision ? current : next));
      setError(undefined);
      if (finished) notify(taskNames[finished.kind] + ' · ' + states[finished.state], open);
    }
    const stop = api.onTasksChanged(receive);
    const notices = new Map<string, string>();
    const stopPreparation = api.onMinecraftPreparation(({ instanceId, state }) => {
      const previous = notices.get(instanceId);
      if (previous) {
        toast.close(previous);
        notices.delete(instanceId);
      }
      if (state === 'ready' || state === 'failed' || state === 'cancelled') {
        notices.set(
          instanceId,
          notify('Minecraft preparation · ' + (state === 'ready' ? 'Ready' : states[state]), open),
        );
      }
    });
    void api.readTasks().then(receive, () => {
      if (subscribed && !received) setError('Could not read task history.');
    });
    return () => {
      subscribed = false;
      stop();
      stopPreparation();
      for (const id of notices.values()) toast.close(id);
    };
  }, [api, open, attempt]);

  const tasks = snapshot?.tasks ?? [];
  return {
    snapshot,
    error,
    reload: () => retry((value) => value + 1),
    count: tasks.filter(activeTask).length,
    needsAttention: tasks.some(({ state }) => state === 'failed' || state === 'interrupted'),
  };
}

type Destinations = {
  api: TaskHubApi;
  instances: Instance[];
  openGame(instance: Instance, panel: string, focusId?: string): void;
  openExtensions(): void;
  openOnline: (() => void) | undefined;
  openCatalogue: (() => void) | undefined;
};

function TaskRow({
  task,
  tasks,
  api,
  instances,
  openGame,
  openExtensions,
  openOnline,
  openCatalogue,
}: Destinations & {
  task: LocalTask;
  tasks: LocalTask[];
}) {
  const action = useAction();
  const instance = instances.find((item) => item.id === task.instanceId);
  const active = activeTask(task);
  const save = task.kind === 'backup' || task.kind === 'restore';
  const online = task.kind === 'sync' || task.kind === 'upload' || task.kind === 'download';
  const catalogue = task.kind === 'game-install';
  const profiles =
    task.kind === 'mod-setup' ||
    task.kind === 'mod-verify' ||
    task.kind === 'mod-profile' ||
    task.kind === 'mod-export' ||
    task.kind === 'mod-recovery';
  const date = new Date(task.updatedAt);
  const review = !active && task.state !== 'completed';
  const progress = task.progress;
  const bytes = task.kind === 'mod-install' || task.kind === 'game-install' || task.kind === 'package';

  return (
    <li className="grid min-w-0 gap-2 rounded-md border bg-card p-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <strong className="text-sm wrap-anywhere">
          {taskNames[task.kind]}
          {instance && ' · ' + instance.name}
        </strong>
        <Badge variant={task.state === 'failed' ? 'destructive' : 'secondary'}>{states[task.state]}</Badge>
        {!active && (
          <time className="text-xs text-muted-foreground" dateTime={date.toISOString()}>
            {date.toLocaleString()}
          </time>
        )}
      </div>
      {active && progress && (
        <Progress value={progress.completed} max={progress.total} aria-label={taskNames[task.kind]}>
          <span className="text-xs tabular-nums">
            {progress.completed.toLocaleString()} of {progress.total.toLocaleString()}
            {bytes && ' bytes'}
            {profiles && ' files'}
          </span>
        </Progress>
      )}
      {review && (
        <p className="muted">
          {task.state === 'interrupted' && 'REZICS Library closed before recording the result. '}
          {online || catalogue
            ? 'Review the current online state before trying again.'
            : save
              ? task.kind === 'restore' && task.state === 'interrupted'
                ? 'Preview a backup to compare it with current saves. A “Before restore” backup alone does not prove the restore finished.'
                : 'Check save history before trying again.'
              : task.kind === 'game-repair'
                ? 'Repair verifies the installed release and may download files.'
                : 'Review the current installation before trying again.'}
        </p>
      )}
      <div className="actions">
        {(task.state === 'queued' || task.state === 'running') && (
          <Button
            size="sm"
            variant="outline"
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                if (!(await api.cancelTask(task.id))) throw new Error('This task can no longer be cancelled.');
              })
            }
          >
            Cancel
          </Button>
        )}
        {instance && retryableRepair(task, tasks) && (
          <Button size="sm" disabled={action.pending} onClick={() => void action.run(() => api.retryTask(task.id))}>
            Retry repair
          </Button>
        )}
        {instance && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              save
                ? openGame(instance, 'saves', 'saves-heading')
                : profiles
                  ? openGame(instance, 'thunderstore', 'mod-profiles')
                  : openGame(instance, task.kind === 'mod-install' ? 'mods' : 'overview')
            }
          >
            {save ? 'Save history' : profiles ? 'Mod profiles' : 'Open game'}
          </Button>
        )}
        {task.kind === 'package' && (
          <Button size="sm" variant="outline" onClick={openExtensions}>
            Extensions
          </Button>
        )}
        {(online || catalogue) &&
          ((catalogue ? openCatalogue : openOnline) ? (
            <Button size="sm" variant="outline" onClick={catalogue ? openCatalogue : openOnline}>
              {catalogue ? 'Open-source games' : 'REZICS online'}
            </Button>
          ) : (
            <span className="muted">Sign in to review online activity.</span>
          ))}
        {!active && (
          <Button
            size="sm"
            variant="ghost"
            disabled={action.pending}
            onClick={() => void action.run(() => api.dismissTask(task.id))}
          >
            Dismiss
          </Button>
        )}
      </div>
      <Failure error={action.error} />
    </li>
  );
}

export function TaskHubPanel({
  hub,
  hasPreparations,
  ...destinations
}: Destinations & {
  api: TaskHubApi & CollectionApi;
  hub: ReturnType<typeof useTaskHub>;
  hasPreparations: boolean;
}) {
  const tasks = hub.snapshot?.tasks ?? [];
  const running = tasks.filter(activeTask);
  const recent = tasks.filter((task) => !activeTask(task));
  function group(label: string, entries: LocalTask[]) {
    if (!entries.length) return null;
    return (
      <section className="grid gap-2" aria-label={label}>
        <h2>{label}</h2>
        <ul className="grid gap-2">
          {entries.map((task) => (
            <TaskRow key={task.id} task={task} tasks={tasks} {...destinations} />
          ))}
        </ul>
      </section>
    );
  }
  return (
    <div className="grid gap-4">
      <Failure error={hub.error} retry={hub.reload} />
      {!hub.snapshot && !hub.error && <Pending>Loading tasks…</Pending>}
      {hub.snapshot && !hub.snapshot.persistent && (
        <Failure error="Could not save task history. New activity is available only until REZICS Library closes." />
      )}
      {group('In progress', running)}
      <ManualModJobs
        api={destinations.api}
        games={destinations.instances}
        openGame={destinations.openGame}
        empty={!!hub.snapshot && !tasks.length && !hasPreparations}
      />
      {group('Recent tasks', recent)}
    </div>
  );
}
