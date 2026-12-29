import { identityPeers } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import type { ApplicationDataKind, LauncherPreferences } from '@rezics/client';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useState } from 'react';
import type {
  ChangeReview,
  CloudChanges,
  DataReview,
  PendingChange,
  PreferenceAction,
  PreferenceReview,
} from '../shared/sync-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';
import { ConfirmAction } from './confirm-action';

const kinds: Record<ApplicationDataKind, string> = {
  collection: 'Collection',
  journal: 'Journal',
  profile: 'Game profile',
  settings: 'Preferences',
  sources: 'Library sources',
  mods: 'Mod list',
};
const states = {
  queued: 'Ready to send',
  retry: 'Delivery unconfirmed',
  conflict: 'Cloud copy changed',
  blocked: 'Needs review',
};

function Preferences({ value }: { value: LauncherPreferences | null }) {
  if (!value) return <p className="muted">No saved preferences</p>;
  const { overlay, favoriteExtensions } = value;
  return (
    <dl className="grid min-w-0 gap-1 text-sm wrap-anywhere">
      <dt className="muted">Overlay</dt>
      <dd>
        {overlay ? (overlay.enabled ? 'On' : 'Off') + ' · ' + overlay.shortcut.replaceAll('-', ' + ') : 'Not saved'}
      </dd>
      <dt className="muted">Extension favorites</dt>
      <dd className="max-h-36 overflow-auto">
        {favoriteExtensions ? favoriteExtensions.join(', ') || 'None' : 'Not saved'}
      </dd>
    </dl>
  );
}

function RecordComparison({ data }: { data: ChangeReview }) {
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      {([data.queued, data.remote] as const).map(({ kind, revision, generation, value }, index) => (
        <div key={index} className="grid min-w-0 content-start gap-1">
          <strong>{index === 0 ? 'Queued copy' : 'Cloud copy'}</strong>
          <p className="muted">
            Generation {generation} · {index === 0 ? 'based on ' : ''}revision {revision}
          </p>
          {value === null ? (
            <p>{index === 0 ? 'Delete the cloud copy' : 'No saved copy'}</p>
          ) : kind === 'settings' ? (
            <Preferences value={value as LauncherPreferences} />
          ) : (
            <pre className="max-h-64 overflow-auto text-xs whitespace-pre-wrap wrap-anywhere select-text">
              {JSON.stringify(value, null, 2)}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}

function Send({ entry, disabled, send }: { entry: PendingChange; disabled: boolean; send(): void }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (entry.retryAt > now) {
      const timeout = setTimeout(() => tick(Date.now()), Math.min(entry.retryAt - now, 30_000));
      return () => clearTimeout(timeout);
    }
  }, [entry.retryAt, now]);
  if (entry.status === 'blocked' || entry.status === 'conflict') return null;
  const waiting = entry.retryAt > now;
  const label = entry.deleted ? 'Delete cloud copy' : entry.attempts ? 'Retry' : 'Send';
  return (
    <Button variant={entry.deleted ? 'destructive' : 'default'} size="sm" onClick={send} disabled={waiting || disabled}>
      {waiting ? 'Retry after ' + new Date(entry.retryAt).toLocaleTimeString() : label}
    </Button>
  );
}

export function CloudPanel({ api, accountId, refresh, localOnly = false }: CloudProps & { localOnly?: boolean }) {
  const [preferences, showPreferences] = useState<PreferenceReview>();
  const [comparison, compare] = useState<ChangeReview>();
  const [changes, showChanges] = useState<CloudChanges>();
  const [snapshot, showSnapshot] = useState<DataReview>();
  const [message, report] = useState('');
  const action = useAction();
  const queue = useRemote(useCallback(() => api.syncPending(), [api]));
  useLoadingFeedback(action.pending, 'activity');
  const pending = action.pending || queue.pending;
  const entries = queue.data?.entries;
  const queuedPeers = identityPeers(
    entries ?? [],
    (row) => row.id,
    (row) => [row.kind, row.title, row.deleted, row.status, row.revision, row.attempts],
  );
  const changedPeers = identityPeers(
    changes?.items ?? [],
    (row) => row.id,
    (row) => [row.kind, row.revision, row.deleted],
  );
  const settingsPending = entries?.some((entry) => entry.kind === 'settings');
  const canQueue = !!preferences && (preferences.cached || preferences.writable) && !settingsPending;
  function run(work: () => Promise<unknown>) {
    return action.run(async () => {
      report('');
      await work();
    });
  }
  function reset() {
    showPreferences(undefined);
    compare(undefined);
    showSnapshot(undefined);
    showChanges(undefined);
    queue.reload();
  }
  function apply(choice: PreferenceAction) {
    if (!preferences) return Promise.resolve();
    return run(async () => {
      const done = await api.applySyncPreferences(preferences.review, choice);
      if (choice === 'export') {
        report(done ? 'Saved a private copy of your cloud preferences.' : 'Export cancelled.');
        return;
      }
      showPreferences(undefined);
      if (choice.startsWith('queue-')) {
        queue.reload();
        report('Saved on this device. Compare the copies in the queue before sending.');
      } else {
        refresh();
        report('Updated preferences on this device.');
      }
    });
  }

  return (
    <section className="grid min-w-0 gap-5" aria-label="Data and sync">
      <div className="grid gap-1">
        <h2>Data and sync</h2>
        <NativeDisclosure label="Verify sync destination">
          <p>
            Account <Identifier value={accountId} label="Account" full />
          </p>
          <p className="muted wrap-anywhere select-text">{queue.data?.origin}</p>
        </NativeDisclosure>
        <p className="muted">Only send changes you choose. Reconnecting leaves the queue on this device.</p>
      </div>
      <div className="grid min-w-0 gap-3">
        <h3>Preferences</h3>
        <div className="actions">
          <Button
            size="sm"
            disabled={pending || localOnly}
            onClick={() => void run(async () => showPreferences(await api.reviewSyncPreferences('live')))}
          >
            Compare with cloud
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => void run(async () => showPreferences(await api.reviewSyncPreferences('cache')))}
          >
            Use offline copy
          </Button>
        </div>
        {preferences && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid min-w-0 content-start gap-1">
                <strong>This device</strong>
                <Preferences value={preferences.local} />
              </div>
              <div className="grid min-w-0 content-start gap-1">
                <strong>
                  {preferences.cached ? 'Last saved copy' : 'Cloud'} · revision {preferences.remote.revision}
                </strong>
                <Preferences value={preferences.remote.value} />
              </div>
            </div>
            <p className="muted">Favorites keep their order. Pulling them never installs or enables extensions.</p>
            {preferences.cached && (
              <p className="muted">
                This copy may be out of date. Sending needs write permission and a matching cloud revision.
              </p>
            )}
            {!preferences.cached && !preferences.writable && <p className="muted">Read-only access</p>}
            {settingsPending && (
              <p className="muted">Send or discard the queued preferences before queuing another change.</p>
            )}
            {canQueue && (
              <div className="actions">
                <Button size="sm" disabled={pending} onClick={() => void apply('queue-both')}>
                  Queue both
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => void apply('queue-overlay')}>
                  Queue Overlay only
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => void apply('queue-favorites')}>
                  Queue favorites only
                </Button>
              </div>
            )}
            {preferences.remote.value && (
              <div className="actions">
                {!preferences.cached && (
                  <>
                    {preferences.remote.value.overlay && (
                      <Button size="sm" disabled={pending} variant="outline" onClick={() => void apply('pull-overlay')}>
                        Use cloud Overlay here
                      </Button>
                    )}
                    {preferences.remote.value.favoriteExtensions && (
                      <Button
                        size="sm"
                        disabled={pending}
                        variant="outline"
                        onClick={() => void apply('pull-favorites')}
                      >
                        Use cloud favorites here
                      </Button>
                    )}
                    <Button size="sm" disabled={pending} variant="outline" onClick={() => void apply('export')}>
                      Export cloud preferences
                    </Button>
                  </>
                )}
                {canQueue && (
                  <ConfirmAction
                    label="Queue preference deletion"
                    title="Remove cloud preferences?"
                    disabled={pending}
                    description="Sending this deletion removes both preferences from REZICS. Local settings stay on each device."
                    confirm={() => apply('queue-delete')}
                  />
                )}
              </div>
            )}
          </>
        )}
      </div>
      {message && <div role="status">{message}</div>}
      <Failure error={action.error} />
      <div className="grid min-w-0 gap-3 border-t border-border pt-4">
        <div className="section-heading">
          <h3>Sync queue {entries && '(' + entries.length + ')'}</h3>
          <Button size="sm" variant="ghost" disabled={pending} onClick={queue.reload}>
            Refresh queue
          </Button>
        </div>
        <Failure error={queue.error} retry={queue.reload} />
        {queue.pending && !entries && <Pending>Reading this device’s queue…</Pending>}
        {entries?.length === 0 && <p className="muted">No pending changes for this account.</p>}
        {entries?.map((entry) => (
          <div className="grid min-w-0 gap-2 border-t border-border pt-3" key={entry.key}>
            <div className="grid min-w-0 gap-1">
              <strong className="wrap-anywhere">
                {entry.deleted ? 'Delete' : 'Update'} {kinds[entry.kind]} {entry.title && <bdi>{entry.title}</bdi>}{' '}
                {entry.id !== 'default' && (!entry.title || queuedPeers.has(entry.id)) && (
                  <Identifier value={entry.id} peers={queuedPeers.get(entry.id)} label={kinds[entry.kind]} />
                )}
              </strong>
              <span className="muted">
                {states[entry.status]} · base revision {entry.revision} · {entry.attempts} of 5 attempts
              </span>
            </div>
            <div className="actions">
              {comparison?.key === entry.key &&
                comparison.writable &&
                comparison.remote.generation === entry.generation &&
                (entry.revision === comparison.remote.revision || entry.attempts > 0) && (
                  <Send
                    entry={entry}
                    disabled={pending}
                    send={() =>
                      void run(async () => {
                        try {
                          await api.syncSend(comparison.review);
                          report('Delivery confirmed. Compare again to see any later changes.');
                          showSnapshot(undefined);
                          if (entry.kind === 'settings') showPreferences(undefined);
                        } finally {
                          compare(undefined);
                          queue.reload();
                        }
                      })
                    }
                  />
                )}
              <Button
                size="sm"
                variant="outline"
                disabled={pending || localOnly}
                onClick={() => void run(async () => compare(await api.syncCompare(entry.key)))}
              >
                {entry.kind === 'journal' ? 'Compare including private notes' : 'Compare copies'}
              </Button>
              <ConfirmAction
                label="Discard"
                title="Discard this queued change?"
                disabled={pending}
                destructive
                description="This removes the queued copy. It cannot undo a change already received by REZICS. Local games and settings stay intact."
                confirm={() =>
                  run(async () => {
                    await api.syncDiscard(entry.key);
                    compare(undefined);
                    queue.reload();
                    report('Removed the queued copy.');
                  })
                }
              />
            </div>
            {comparison?.key === entry.key && (
              <>
                <RecordComparison data={comparison} />
                {!comparison.writable ? (
                  <p className="muted">Read-only access. Check this device’s write permissions.</p>
                ) : entry.generation !== comparison.remote.generation ? (
                  <p className="muted">
                    Cloud data was cleared. Discard this change and start a new review to upload again.
                  </p>
                ) : entry.kind === 'journal' && entry.revision !== comparison.remote.revision ? (
                  <p className="muted">
                    The journal changed. Discard this change and compare again in Game profiles to choose which fields
                    to transfer.
                  </p>
                ) : entry.status === 'conflict' ||
                  entry.status === 'blocked' ||
                  entry.revision !== comparison.remote.revision ? (
                  <p className="muted">
                    Discard to keep the cloud copy. To replace it, queue the entire reviewed change against this
                    revision and send it separately.
                  </p>
                ) : (
                  <p className="muted">Sending replaces this cloud copy. Local data stays on this device.</p>
                )}
                <div className="actions">
                  {comparison.writable &&
                    entry.generation === comparison.remote.generation &&
                    (entry.kind !== 'journal' || entry.revision === comparison.remote.revision) &&
                    (entry.status === 'conflict' ||
                      entry.status === 'blocked' ||
                      entry.revision !== comparison.remote.revision) && (
                      <ConfirmAction
                        label="Queue against this revision"
                        title="Replace the entire cloud copy on next send?"
                        disabled={pending}
                        description="This creates a new request for the queued copy, including any deletions. Check both copies first."
                        confirm={() =>
                          run(async () => {
                            await api.syncResolve(comparison.review);
                            compare(undefined);
                            queue.reload();
                            report('Queued a new request. Send it when ready.');
                          })
                        }
                      />
                    )}
                  <Button size="sm" variant="ghost" onClick={() => compare(undefined)}>
                    Hide comparison
                  </Button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
      <NativeDisclosure label="Changes on other devices">
        <div className="grid min-w-0 gap-2">
          <p className="muted">
            Check up to 50 changes at a time. This updates the offline copy and leaves your games and settings alone.
          </p>
          <div>
            <Button
              size="sm"
              variant="outline"
              disabled={pending || localOnly}
              onClick={() =>
                void run(async () => {
                  showChanges(await api.syncChanges());
                  showPreferences(undefined);
                  compare(undefined);
                })
              }
            >
              {changes?.hasMore ? 'Next changes' : 'Check for changes'}
            </Button>
          </div>
          {changes && (
            <div className="grid max-h-64 min-w-0 gap-1 overflow-auto text-sm">
              <p role="status">
                {changes.items.length} changes · generation {changes.generation}
              </p>
              {changes.items.map(({ kind, id, revision, deleted }) => (
                <p className="wrap-anywhere" key={kind + id + revision}>
                  {kinds[kind]} · {deleted ? 'Deleted' : 'Updated'} · revision {revision}{' '}
                  {id !== 'default' && <Identifier value={id} peers={changedPeers.get(id)} label={kinds[kind]} />}
                </p>
              ))}
            </div>
          )}
        </div>
      </NativeDisclosure>
      <NativeDisclosure label="Export and delete Launcher data">
        <div className="grid min-w-0 gap-3">
          <p className="muted">
            Includes preferences, profiles, collections, journals with private notes, mod lists and Library sources.
            Saves and activity are managed separately.
          </p>
          <div className="actions">
            <Button
              size="sm"
              disabled={pending || localOnly}
              variant="outline"
              onClick={() => void run(async () => showSnapshot(await api.reviewSyncData()))}
            >
              Review all cloud data
            </Button>
            <ConfirmAction
              label="Clear offline copy"
              title="Clear cached records on this device?"
              disabled={pending}
              description="Queued changes, local settings and cloud records stay intact."
              confirm={() =>
                run(async () => {
                  await api.syncForgetCache();
                  reset();
                  report('Cleared the offline copy.');
                })
              }
            />
          </div>
          {snapshot && (
            <>
              <p>
                Generation {snapshot.generation} ·{' '}
                {Object.entries(snapshot.counts)
                  .map(([name, count]) => kinds[name as ApplicationDataKind] + ' × ' + count)
                  .join(', ') || 'No saved records'}
              </p>
              <p className="muted">Exports are unencrypted JSON files. Choose a private folder.</p>
              <div className="actions">
                <Button
                  size="sm"
                  disabled={pending}
                  variant="outline"
                  onClick={() =>
                    void run(async () =>
                      report((await api.exportSyncData(snapshot.review)) ? 'Saved cloud data.' : 'Export cancelled.'),
                    )
                  }
                >
                  Export all records
                </Button>
                {snapshot.writable && (
                  <ConfirmAction
                    label="Clear all cloud records"
                    title="Permanently clear Launcher data?"
                    destructive
                    disabled={pending || entries?.length !== 0}
                    description={
                      'Remove the reviewed records from ' +
                      accountId +
                      ' and invalidate older queued uploads on all devices. Local games and settings stay intact.'
                    }
                    confirm={() =>
                      run(async () => {
                        await api.clearSyncData(snapshot.review);
                        reset();
                        report('Cleared Launcher cloud records.');
                      })
                    }
                  />
                )}
              </div>
            </>
          )}
        </div>
      </NativeDisclosure>
    </section>
  );
}
