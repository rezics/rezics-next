import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { CircleUserRound, CloudCheck, CloudOff, CloudAlert, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CompanionClient, type Companion } from './client';
import type { Product } from './shelf';

export type { Companion } from './client';

export function useCompanion({ area, origin, describe, valid }: Product): Companion {
  const client = useMemo(() => new CompanionClient({ area, origin, describe, valid }), [area, origin, describe, valid]);
  const state = useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot);
  useEffect(client.mount, [client]);
  const save = useMemo(() => client.save.bind(client, state.owner), [client, state.owner]);
  return useMemo(
    () => ({
      ...state,
      save,
      describe,
      connect: client.connect,
      disconnect: client.disconnect,
      enable: client.enable,
      sync: client.sync,
      review: client.review,
    }),
    [client, state, save, describe],
  );
}

const names: Record<Companion['status'], string> = {
  off: 'Paused',
  checking: 'Signing in',
  working: 'Syncing',
  current: 'Synced',
  conflict: 'Review changes',
  capacity: 'Library full',
  error: 'Retry sync',
  offline: 'Offline',
  reset: 'Sync paused',
  denied: 'Access needed',
};
const details: Record<Companion['status'], string> = {
  off: 'Your private copy stays here. Resume to send your changes and get updates from your other devices.',
  checking: 'Finish signing in on REZICS, then return here.',
  working: 'Updating your private library…',
  current: 'Your private library syncs automatically across devices signed in to this account.',
  conflict: 'Two copies changed. Choose which version to keep on your devices.',
  offline: 'Reconnect to check for changes. Saved edits stay on this device.',
  denied:
    'Check that you’re signed in on REZICS and that your browser allows this site and its cookies. Private sync also needs account data access.',
  capacity: 'The library is full. Remove unneeded items and try again.',
  reset: 'The account copy was cleared elsewhere. Resume only if you want to upload this copy again.',
  error: 'Could not update the library. Check site access and available storage.',
};
export function AccountButton({ account, compact = false }: { account: Companion; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const { ready, enabled, owner, cursor, status, conflicts, describe } = account;
  const label = !ready && status === 'off' ? 'Sign in' : names[status];
  const Icon = !ready
    ? CircleUserRound
    : status === 'current'
      ? CloudCheck
      : status === 'working'
        ? RefreshCw
        : !enabled || status === 'offline'
          ? CloudOff
          : CloudAlert;
  const conflict = conflicts?.[0];
  const checking = status === 'checking';
  useEffect(() => {
    setConfirm(undefined);
  }, [owner, open, cursor]);
  return (
    <>
      <Button
        type="button"
        ref={trigger}
        variant="ghost"
        size={compact ? 'icon-sm' : 'sm'}
        className="ui-control-sm shrink-0"
        aria-label={'REZICS account, ' + label}
        title={'REZICS account · ' + label}
        onClick={() => setOpen(true)}
      >
        <Icon aria-hidden="true" />
        {!compact && label}
      </Button>
      <ResponsiveDialog
        title="REZICS account"
        description={null}
        closeLabel="Close"
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => trigger.current ?? false}
      >
        <div className="grid min-w-0 gap-4 text-sm">
          {owner && (
            <p className="text-muted-foreground" title={owner}>
              Private library · {owner.slice(0, 8)}
            </p>
          )}
          <p role="status">
            {!ready && status === 'off'
              ? 'Use your REZICS sign-in to sync your private library automatically. Existing device-only items stay here unless you choose to copy them.'
              : details[status]}
          </p>
          {!ready ? (
            <Button type="button" className="ui-control" onClick={checking ? account.disconnect : account.connect}>
              {checking ? 'Cancel' : 'Use REZICS account'}
            </Button>
          ) : (
            <>
              {conflict && (
                <section className="grid gap-3" aria-label="Review changes">
                  <p>{conflicts?.length} remaining</p>
                  {(['local', 'remote'] as const).map((side) => {
                    const value = conflict[side];
                    const other = side === 'local' ? conflict.remote : conflict.local;
                    const preview = value === null ? 'Deleted' : (describe?.(conflict.id, value, other) ?? value);
                    const full = value === null ? undefined : describe?.(conflict.id, value, other, true);
                    return (
                      <div key={side} className="grid gap-2">
                        <strong>{side === 'local' ? 'This device' : 'Account'}</strong>
                        <p className="bg-muted max-h-40 overflow-auto rounded-md p-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {preview}
                        </p>
                        {full && full !== preview && (
                          <NativeDisclosure label="Show full changes">
                            <p className="max-h-52 overflow-auto whitespace-pre-wrap">{full}</p>
                          </NativeDisclosure>
                        )}
                        <Button
                          type="button"
                          className="ui-control"
                          variant="outline"
                          onClick={() => account.review?.({ ...conflict, use: side })}
                        >
                          {side === 'local' ? 'Keep device version' : 'Keep account version'}
                        </Button>
                      </div>
                    );
                  })}
                </section>
              )}
              <div className="flex flex-wrap gap-2">
                {enabled && (
                  <Button type="button" className="ui-control" disabled={status === 'working'} onClick={account.sync}>
                    Sync now
                  </Button>
                )}
                <Button
                  type="button"
                  className="ui-control"
                  variant={enabled ? 'outline' : 'default'}
                  onClick={() => account.enable(!enabled)}
                >
                  {enabled ? 'Pause on this device' : 'Resume sync'}
                </Button>
              </div>
              <div className="grid justify-items-start gap-2 border-t pt-3">
                <p className="text-muted-foreground">
                  Disconnect to hide this library here. You stay signed in on the website.
                </p>
                <Button type="button" className="ui-control" variant="outline" onClick={account.disconnect}>
                  Disconnect
                </Button>
                {enabled &&
                  cursor &&
                  account.review &&
                  (confirm === cursor ? (
                    <>
                      <p>Clear this library from your account and pause sync? The copy on this device stays here.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          className="ui-control"
                          variant="outline"
                          onClick={() => setConfirm(undefined)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          className="ui-control"
                          variant="destructive"
                          onClick={() => account.review?.({ use: 'clear', cursor, full: status === 'capacity' })}
                        >
                          Clear account copy
                        </Button>
                      </div>
                    </>
                  ) : (
                    <Button type="button" className="ui-control" variant="ghost" onClick={() => setConfirm(cursor)}>
                      Clear account copy…
                    </Button>
                  ))}
              </div>
            </>
          )}
        </div>
      </ResponsiveDialog>
    </>
  );
}
