import { identityPeers } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import {
  minecraftLoaderNames,
  installSourceLabel,
  type Instance,
  type AutomaticBackupStatus,
  type RestorePreview,
  type Snapshot,
  type VisualNovelRestoreChoice,
  type VisualNovelSaveRoot,
} from '@rezics/launcher-contract';
import { EmptyState } from '@rezics/ui/empty-state';
import { MetaLine } from '@rezics/ui/meta-line';
import { Alert, AlertDescription } from '@rezics/ui/shadcn/alert';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Archive } from 'lucide-react';
import type { FormEvent } from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, Pending, useAction, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';
import { RestoreSetup, sessionSetupName } from '../plugins/visual-novel/presets';
import { MinecraftWorldTransfers } from './world-transfers';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const integers = new Intl.NumberFormat();
const allWorlds = ':all';
const leaveInBackup = ':leave-in-backup';
export const saveFolderNames: Record<VisualNovelSaveRoot, string> = {
  game: 'Game save folder',
  renpy: 'Ren’Py user saves',
  kirikiri: 'KiriKiri save folder',
  selected: 'Manually selected folder',
};

function VisualNovelRestoreFolders({
  plan,
  disabled,
  change,
}: {
  plan: NonNullable<RestorePreview['visualNovel']>;
  disabled: boolean;
  change: (choices: VisualNovelRestoreChoice[]) => void;
}) {
  const fields = useId();
  const items = [
    ...plan.destinations.map(({ id }) => ({ value: id, label: saveFolderNames[id] })),
    { value: leaveInBackup, label: 'Leave in backup' },
  ];
  return (
    <FieldGroup>
      {plan.sources.map(({ id, files, bytes, changedLocation }) => {
        const current = plan.choices.find(({ sourceId }) => sourceId === id);
        const replacement = changedLocation && plan.destinations.find((target) => target.id === id);
        const field = `${fields}-${id}`;
        return (
          <Field key={id}>
            <FieldLabel htmlFor={field}>{saveFolderNames[id]} destination</FieldLabel>
            <MetaLine className="muted" items={[`${formatFileCount(files)} in backup`, formatSize(bytes)]} />
            {replacement && (
              <FieldDescription id={field + '-change'} className="wrap-anywhere">
                The save path has changed since this backup.
                {current?.targetId !== id && (
                  <>
                    {' '}
                    Its current location is <bdi className="font-medium text-foreground">{replacement.path}</bdi>.
                  </>
                )}
              </FieldDescription>
            )}
            <Select
              items={items}
              value={current ? (current.targetId ?? leaveInBackup) : null}
              disabled={disabled}
              onValueChange={(value) => {
                if (!value) return;
                const targetId = value === leaveInBackup ? null : plan.destinations.find(({ id }) => id === value)?.id;
                if (targetId === undefined) return;
                change([...plan.choices.filter(({ sourceId }) => sourceId !== id), { sourceId: id, targetId }]);
              }}
            >
              <SelectTrigger id={field} aria-describedby={replacement ? field + '-change' : undefined}>
                <SelectValue placeholder="Choose a destination" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {items.map(({ value, label }) => (
                    <SelectItem
                      key={value}
                      value={value}
                      disabled={plan.choices.some(({ sourceId, targetId }) => sourceId !== id && targetId === value)}
                    >
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        );
      })}
    </FieldGroup>
  );
}

export function useAutomaticBackup(
  api: Pick<DesktopApi, 'automaticBackupStatus' | 'onAutomaticBackup'>,
  instanceId: string,
) {
  const [observed, setObserved] = useState<AutomaticBackupStatus>();
  useEffect(
    () =>
      api.onAutomaticBackup((id, value) => {
        if (id === instanceId) setObserved(value);
      }),
    [api, instanceId],
  );
  const initial = useRemote(useCallback(() => api.automaticBackupStatus(instanceId), [api, instanceId]));
  return { status: observed ?? initial.data, error: observed ? undefined : initial.error, reload: initial.reload };
}

export function Saves({
  instance,
  running,
  automatic,
}: {
  instance: Instance;
  running: boolean;
  automatic: ReturnType<typeof useAutomaticBackup>;
}) {
  const { id: instanceId, name: instanceName } = instance;
  const minecraft = instance.kind === 'minecraft';
  const api = window.launcher;
  const labelId = useId();
  const scopeId = useId();
  const [label, setLabel] = useState('');
  const [world, setWorld] = useState(allWorlds);
  const [preview, setPreview] = useState<RestorePreview>();
  const [deleting, setDeleting] = useState<Snapshot>();
  const [status, setStatus] = useState<string | RestorePreview>('');
  const [failedRestore, setFailedRestore] = useState<{ id: string; message: string }>();
  const load = useCallback(() => api.readSnapshotHistory(instanceId), [api, instanceId]);
  const history = useRemote(load);
  const issues = history.data?.issues;
  const failedRow = history.data?.snapshots.find(({ id }) => id === failedRestore?.id);
  const worlds = useRemote(
    useCallback(
      () => (minecraft ? api.listMinecraftWorlds(instanceId) : Promise.resolve([])),
      [api, instanceId, minecraft],
    ),
  );
  const reloadHistory = history.reload;
  const reloadWorlds = worlds.reload;
  const refresh = useCallback(() => {
    reloadHistory();
    if (minecraft) reloadWorlds();
  }, [minecraft, reloadHistory, reloadWorlds]);
  useEffect(
    () =>
      api.onSaveHistoryChanged((changedInstanceId) => {
        if (changedInstanceId === instanceId) refresh();
      }),
    [api, instanceId, refresh],
  );
  const action = useAction();
  useLoadingFeedback(deleting !== undefined && action.pending, 'cover');
  const backupState = automatic.status?.state;
  const previousBackupState = useRef(backupState);
  useEffect(() => {
    if (previousBackupState.current === 'running' && backupState !== 'running') refresh();
    previousBackupState.current = backupState;
  }, [backupState, refresh]);
  const savesBusy = running || backupState === 'running';
  const worldAvailable = world === allWorlds || worlds.data?.some((entry) => entry.id === world);
  const scopeItems = [
    { value: allWorlds, label: 'All worlds' },
    ...(worlds.data ?? []).map(({ id, name }) => ({ value: id, label: name })),
  ];

  async function restore(from: RestorePreview) {
    if (!from.review) return;
    try {
      await api.restoreSnapshot(instanceId, from.snapshot.id, from.minecraftVersionRisk, from.review);
      setStatus(from);
    } catch (error) {
      setFailedRestore({
        id: from.snapshot.id,
        message:
          error instanceof Error ? error.message : 'Restore failed. Check the current saves before trying again.',
      });
    } finally {
      setPreview(undefined);
      refresh();
    }
  }

  function backup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!worldAvailable) return;
    void action.run(async () => {
      setStatus('');
      await api.createSnapshot(
        instanceId,
        label.trim() || undefined,
        minecraft && world !== allWorlds ? { kind: 'world', id: world } : undefined,
      );
      setLabel('');
      history.reload();
      setStatus('Backup created.');
    });
  }

  return (
    <section className="stack" aria-labelledby="saves-heading">
      <div className="section-heading">
        <h2 id="saves-heading" tabIndex={-1}>
          Save history
        </h2>
        <div className="actions">
          <Button
            variant="outline"
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                setStatus('');
                const imported = await api.importSnapshot(instanceId);
                if (imported) {
                  history.reload();
                  setStatus('Backup imported. Preview it before restoring.');
                }
              })
            }
          >
            Import backup
          </Button>
          <Button variant="ghost" disabled={history.pending || (minecraft && worlds.pending)} onClick={refresh}>
            Refresh
          </Button>
        </div>
      </div>
      {running && (
        <Alert role="status">
          <AlertDescription>Close the game before changing its saves.</AlertDescription>
        </Alert>
      )}
      <form onSubmit={backup}>
        <FieldGroup className="search">
          {minecraft && (
            <Field data-disabled={savesBusy || action.pending || undefined}>
              <FieldLabel className="sr-only" htmlFor={scopeId}>
                Backup scope
              </FieldLabel>
              <Select
                items={scopeItems}
                value={world}
                disabled={savesBusy || action.pending || (worlds.pending && !worlds.data)}
                onValueChange={(item) => setWorld(item ?? allWorlds)}
              >
                <SelectTrigger id={scopeId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {scopeItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          <Field data-disabled={savesBusy || action.pending || undefined}>
            <FieldLabel className="sr-only" htmlFor={labelId}>
              Backup label
            </FieldLabel>
            <Input
              id={labelId}
              name="label"
              placeholder="Backup label (optional)"
              maxLength={120}
              value={label}
              disabled={savesBusy || action.pending}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Button type="submit" disabled={savesBusy || action.pending || !worldAvailable}>
            <Archive aria-hidden="true" data-icon="inline-start" /> Back up
          </Button>
        </FieldGroup>
      </form>
      {minecraft && (
        <MinecraftWorldTransfers
          api={api}
          instanceId={instanceId}
          worldId={world !== allWorlds && worldAvailable ? world : undefined}
          locked={savesBusy || action.pending}
          imported={(id) => {
            reloadWorlds();
            setWorld(id);
          }}
        />
      )}
      {minecraft && <Failure error={worlds.error} retry={worlds.reload} />}
      {minecraft && !worldAvailable && !worlds.pending && (
        <Failure error="The selected world is unavailable. Choose another world or back up all worlds." />
      )}
      <Failure error={history.error} retry={history.reload} />
      <Failure error={automatic.error} retry={automatic.reload} />
      {backupState === 'running' && <Pending>Backing up saves…</Pending>}
      {automatic.status?.state === 'failed' && (
        <div className="grid gap-2">
          <Failure error={`Automatic backup failed. ${automatic.status.message}`} />
          <Button
            className="justify-self-start"
            variant="outline"
            size="sm"
            disabled={savesBusy || action.pending}
            onClick={() =>
              void action.run(async () => {
                setStatus('');
                await api.retryAutomaticBackup(instanceId);
                refresh();
                setStatus('Automatic backup complete.');
              })
            }
          >
            Retry automatic backup
          </Button>
        </div>
      )}
      {!deleting && <Failure error={action.error} />}
      {failedRestore && !failedRow && <Failure error={failedRestore.message} />}
      {status && (
        <Alert role="status" tabIndex={-1} ref={typeof status === 'string' ? undefined : focusResult}>
          <AlertDescription className="[overflow-wrap:anywhere]">
            {typeof status === 'string' ? (
              status
            ) : (
              <>
                <strong className="text-foreground">Backup restored.</strong>
                <p>
                  {instanceName} · {status.snapshot.selection?.id ?? (minecraft ? 'All worlds' : 'Selected saves')}
                </p>
                <p>
                  Restored from {status.snapshot.label && <strong>{status.snapshot.label} · </strong>}
                  {date.format(new Date(status.snapshot.createdAt))}
                </p>
                {status.snapshot.visualNovelSession && (
                  <p>
                    Setup at exit · <bdi>{sessionSetupName(status.snapshot.visualNovelSession)}</bdi>. Your launch setup
                    is unchanged.
                  </p>
                )}
                {status.minecraftVersionRisk ? (
                  <p>
                    {status.minecraftVersionRisk.source === 'world' ? 'World saved in' : 'Backup from'} Minecraft{' '}
                    {status.minecraftVersionRisk.backupVersion}. This instance still uses{' '}
                    {status.minecraftVersionRisk.targetVersion}.
                  </p>
                ) : (
                  status.snapshot.minecraft && <p>Backup from Minecraft {status.snapshot.minecraft.version}</p>
                )}
                {status.targets.some((target) => target.sharedWith?.length) && (
                  <p>The restore also changed saves used by other installations.</p>
                )}
                {recoveryNote(status, true)}
              </>
            )}
          </AlertDescription>
        </Alert>
      )}
      {action.pending && <Pending>Working on saves…</Pending>}
      {history.pending && !history.data && <Pending>Loading save history…</Pending>}
      {issues && issues.length > 0 && (
        <div className="space-y-1">
          <p className="font-medium">
            {issues.length} {issues.length === 1 ? 'backup record' : 'backup records'} could not be read
          </p>
          <details>
            <NativeDisclosureSummary moreLabel="Show more" lessLabel="Show less" />
            <ul className="mt-2 divide-y divide-border text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {issues.map(({ id, reason }) => (
                <li className="grid py-1.5" key={id}>
                  <Identifier value={id} full label="Unreadable backup" />
                  <span>{reason === 'invalid-metadata' ? 'Invalid metadata' : 'Metadata unavailable'}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
      {history.data?.snapshots.length === 0 && issues?.length === 0 && (
        <EmptyState density="compact" headingLevel={3} title="No local backups yet." />
      )}
      {preview && (
        <RestoreReview
          api={api}
          instance={instance}
          preview={preview}
          savesBusy={savesBusy}
          action={action}
          setPreview={(value) => {
            setPreview(value);
            if (!value) requestAnimationFrame(() => document.getElementById(labelId + preview.snapshot.id)?.focus());
          }}
          restore={(from) => (from.minecraftVersionRisk ? action.run(() => restore(from)) : restore(from))}
        />
      )}
      {!preview && (
        <ul className="rows">
          {history.data?.snapshots.map((snapshot) => (
            <li className="row-item" key={snapshot.id}>
              {snapshot.id === failedRow?.id && (
                <div className="mt-2" tabIndex={-1} ref={focusResult}>
                  <Failure error={failedRestore?.message} />
                </div>
              )}
              <div className="row-content">
                <SnapshotDetails snapshot={snapshot} />
                <div className="actions">
                  <Button
                    variant="outline"
                    disabled={action.pending}
                    id={labelId + snapshot.id}
                    onClick={() => {
                      setFailedRestore(undefined);
                      void action.run(async () => {
                        setStatus('');
                        setPreview(await api.previewRestore(instanceId, snapshot.id));
                      });
                    }}
                  >
                    Preview restore
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(async () => {
                        setStatus('');
                        const pinned = !snapshot.pinned;
                        await api.setSnapshotPinned(instanceId, snapshot.id, pinned);
                        setStatus(pinned ? 'Backup pinned.' : 'Backup unpinned.');
                        history.reload();
                      })
                    }
                  >
                    {snapshot.pinned ? 'Unpin' : 'Pin'}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(async () => {
                        setStatus('');
                        const folder = await api.exportSnapshot(instanceId, snapshot.id);
                        if (folder) setStatus(`Backup exported to ${folder}`);
                      })
                    }
                  >
                    Export
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={action.pending || snapshot.pinned}
                    onClick={() => {
                      setStatus('');
                      setDeleting(snapshot);
                    }}
                  >
                    Delete…
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <AlertDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open && !action.pending) setDeleting(undefined);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this backup?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? backupTitle(deleting) + (deleting.label ? ' · ' + date.format(new Date(deleting.createdAt)) : '')
                : 'This backup'}{' '}
              will be removed from the save history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Failure error={action.error} />
          {action.pending && <Pending>Deleting backup…</Pending>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={action.pending}>Keep backup</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={action.pending}
              onClick={() => {
                if (!deleting) return;
                void action.run(async () => {
                  await api.deleteSnapshot(instanceId, deleting.id);
                  setPreview((current) => (current?.snapshot.id === deleting.id ? undefined : current));
                  setDeleting(undefined);
                  setStatus('Backup deleted.');
                  history.reload();
                });
              }}
            >
              Delete backup
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function focusResult(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView({ block: 'center' });
}

function recoveryNote(preview: RestorePreview, restored = false) {
  if (!preview.targets.some(({ path }) => preview.currentSaves[path])) return '';
  return restored
    ? 'The new “Before restore” backup holds the previous saves.'
    : 'Launcher will keep the saves it replaces in a backup named “Before restore”.';
}

export function RestoreReview({
  api,
  instance,
  preview,
  savesBusy,
  action,
  setPreview,
  restore,
}: {
  api: Pick<DesktopApi, 'previewRestore'>;
  instance: Instance;
  preview: RestorePreview;
  savesBusy: boolean;
  action: ReturnType<typeof useAction>;
  setPreview(value: RestorePreview | undefined): void;
  restore(preview: RestorePreview): Promise<void>;
}) {
  const { id: instanceId, name: instanceName } = instance;
  const minecraft = instance.kind === 'minecraft';
  const versionRisk = preview.minecraftVersionRisk;
  const shared = preview.targets.some((target) => target.sharedWith?.length);
  const peers = identityPeers(
    [instance, ...preview.targets.flatMap((target) => target.sharedWith ?? [])],
    (row) => row.id,
    (row) => [
      row.name,
      row.installSource && installSourceLabel(row.installSource),
      'archived' in row && row.archived === true,
    ],
  );
  const moved = preview.visualNovel?.sources.some((source) => source.changedLocation);
  const [confirmed, setConfirmed] = useState<RestorePreview>();
  const confirmId = useId();
  const approved = shared && confirmed === preview;
  async function submit() {
    if (!preview.review || (shared && !approved)) return;
    await restore(approved ? { ...preview, review: { ...preview.review, confirmShared: true } } : preview);
  }
  return (
    <div
      className="grid min-w-0 gap-3 border-t py-4 outline-offset-4 [overflow-wrap:anywhere]"
      aria-label="Restore preview"
      tabIndex={-1}
      ref={focusResult}
    >
      <h3>Restore destinations</h3>
      <SnapshotDetails snapshot={preview.snapshot} />
      {preview.snapshot.visualNovelSession && <RestoreSetup session={preview.snapshot.visualNovelSession} />}
      <p className="[overflow-wrap:anywhere]">
        Restore to{' '}
        <strong>
          <bdi>{instanceName}</bdi>
        </strong>
        {(shared || moved) && (
          <>
            {instance.installSource && (
              <>
                {' '}
                · <bdi>{installSourceLabel(instance.installSource)}</bdi>
              </>
            )}
            {peers.has(instanceId) && (
              <>
                {' '}
                <Identifier value={instanceId} peers={peers.get(instanceId)} label="Installation" />
              </>
            )}
          </>
        )}
      </p>
      {minecraft && !preview.snapshot.minecraft && (
        <p className="[overflow-wrap:anywhere]">
          {preview.snapshot.selection ? `World ${preview.snapshot.selection.id}` : 'All worlds'}
        </p>
      )}
      {preview.visualNovel && (
        <VisualNovelRestoreFolders
          plan={preview.visualNovel}
          disabled={savesBusy || action.pending}
          change={(choices) => {
            setConfirmed(undefined);
            void action.run(async () => setPreview(await api.previewRestore(instanceId, preview.snapshot.id, choices)));
          }}
        />
      )}
      {versionRisk && (
        <Alert variant="destructive">
          <AlertDescription className="[overflow-wrap:anywhere]">
            {versionRisk.source === 'world'
              ? `This backup includes a world saved in Minecraft ${versionRisk.backupVersion}.`
              : `This backup records Minecraft ${versionRisk.backupVersion}.`}{' '}
            This instance uses Minecraft {versionRisk.targetVersion}. Opening restored worlds in the older version can
            damage them.
          </AlertDescription>
        </Alert>
      )}
      <ul className="rows">
        {preview.targets.map(({ path, files, bytes, sharedWith }) => {
          const current = preview.currentSaves[path];
          return (
            <li key={path} className="target">
              <strong>{path}</strong>
              {!!sharedWith?.length && (
                <div className="grid gap-2 rounded-lg bg-muted/60 p-3 text-sm">
                  <strong>Other installations using these saves</strong>
                  <ul className="grid gap-2">
                    {sharedWith.map((other) => (
                      <li key={JSON.stringify([other.id, other.path])} className="grid min-w-0 gap-1">
                        <span>
                          <bdi>{other.name}</bdi>
                          {other.installSource && (
                            <>
                              {' '}
                              · <bdi>{installSourceLabel(other.installSource)}</bdi>
                            </>
                          )}
                          {other.archived && ' · Archived'}{' '}
                          {peers.has(other.id) && (
                            <Identifier value={other.id} peers={peers.get(other.id)} label="Installation" />
                          )}
                        </span>
                        {other.path !== path && (
                          <span>
                            Overlapping folder · <bdi>{other.path}</bdi>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="font-medium">Current save</dt>
                  <dd>
                    {current ? (
                      <MetaLine items={[formatFileCount(current.files), formatSize(current.bytes)]} />
                    ) : (
                      'No save at this location'
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium">After restore</dt>
                  <dd>
                    <MetaLine items={[formatFileCount(files), formatSize(bytes)]} />
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
      {recoveryNote(preview) && <p>{recoveryNote(preview)}</p>}
      {preview.visualNovel && !preview.review && (
        <p className="muted" role="status">
          {!preview.visualNovel.destinations.length
            ? 'Choose a save folder in Settings, then preview this backup again.'
            : preview.visualNovel.choices.length < preview.visualNovel.sources.length
              ? 'Choose a destination for each folder or leave it in the backup.'
              : 'Choose at least one destination to restore saves.'}
        </p>
      )}
      {shared && preview.review && (
        <Field orientation="horizontal">
          <Checkbox
            id={confirmId}
            checked={approved}
            disabled={savesBusy || action.pending}
            onCheckedChange={(value) => setConfirmed(value ? preview : undefined)}
          />
          <FieldLabel htmlFor={confirmId}>I understand this changes saves for the listed installations.</FieldLabel>
        </Field>
      )}
      <div className="actions">
        {versionRisk ? (
          <ConfirmAction
            key={versionRisk.targetVersion}
            label="Restore this backup"
            title="Restore to an older Minecraft version?"
            description={`Opening worlds from Minecraft ${versionRisk.backupVersion} in ${versionRisk.targetVersion} can damage them. Launcher backs up any live saves it replaces.`}
            disabled={!preview.review || savesBusy || action.pending || (shared && !approved)}
            destructive
            confirm={submit}
          />
        ) : (
          <Button
            variant="destructive"
            disabled={!preview.review || savesBusy || action.pending || (shared && !approved)}
            onClick={() => void action.run(submit)}
          >
            {shared
              ? 'Restore shared saves'
              : preview.visualNovel?.choices.some(({ targetId }) => targetId === null)
                ? 'Restore selected folders'
                : 'Restore this backup'}
          </Button>
        )}
        <Button variant="ghost" disabled={action.pending} onClick={() => setPreview(undefined)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function backupTitle(snapshot: Snapshot) {
  const name = snapshot.label || date.format(new Date(snapshot.createdAt));
  return snapshot.visualNovelSession ? name + ' · ' + sessionSetupName(snapshot.visualNovelSession) : name;
}

export function SnapshotDetails({ snapshot }: { snapshot: Snapshot }) {
  const created = date.format(new Date(snapshot.createdAt));
  return (
    <div className="row-text">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <strong className="wrap-anywhere">
          <bdi>{backupTitle(snapshot)}</bdi>
        </strong>
        {snapshot.pinned && <Badge variant="secondary">Pinned</Badge>}
      </div>
      <MetaLine
        className="muted"
        items={[snapshot.label && created, formatFileCount(snapshot.files), formatSize(snapshot.bytes)]}
      />
      {snapshot.minecraft && (
        <MetaLine
          className="muted"
          items={[
            snapshot.selection ? `World · ${snapshot.selection.id}` : 'All worlds',
            `Minecraft ${snapshot.minecraft.version}`,
            [minecraftLoaderNames[snapshot.minecraft.loader], snapshot.minecraft.loaderVersion]
              .filter(Boolean)
              .join(' '),
            snapshot.minecraft.mods.length > 0 && `${snapshot.minecraft.mods.length} mods`,
          ]}
        />
      )}
    </div>
  );
}

function formatFileCount(files: number) {
  return `${integers.format(files)} ${files === 1 ? 'file' : 'files'}`;
}

export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unit = bytes <= 0 ? 0 : Math.max(0, Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024))));
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(bytes / 1024 ** unit)} ${units[unit]}`;
}
