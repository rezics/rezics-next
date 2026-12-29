import type { Session } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Switch } from '@rezics/ui/shadcn/switch';
import { Shield } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { guestAccess, networkWarning, type ProtectedGameDesktopApi } from '../shared/protected-game';
import { Failure, Pending, useAction, useRemote } from './actions';

type Props = {
  api: ProtectedGameDesktopApi;
  instanceId: string;
  name: string;
  disabled: boolean;
};

export function ProtectedPlay(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" disabled={props.disabled} onClick={() => setOpen(true)}>
        <Shield aria-hidden="true" data-icon="inline-start" /> Protected play
      </Button>
      {open && <Review {...props} close={() => setOpen(false)} />}
    </>
  );
}

function Review({ api, instanceId, name, disabled, close }: Props & { close: () => void }) {
  const networkId = useId();
  const [network, setNetwork] = useState(false);
  const request = useRef<string | undefined>(undefined);
  const review = useRemote(
    useCallback(() => {
      const id = crypto.randomUUID();
      request.current = id;
      return api.reviewProtectedGame(instanceId, id);
    }, [api, instanceId]),
  );
  const action = useAction();
  const details = review.data;
  useEffect(
    () => () => {
      if (request.current) void api.discardProtectedGame(request.current).catch(() => {});
    },
    [api, instanceId],
  );
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !action.pending) close();
      }}
    >
      <DialogContent className="library-dialog gap-4 sm:max-w-lg" showCloseButton={!action.pending}>
        <DialogHeader>
          <DialogTitle>Review protected play</DialogTitle>
          <DialogDescription>
            <bdi className="mb-2 block font-semibold text-foreground wrap-anywhere">{name}</bdi>
            Use an unpacked game in its own folder. Remove private files first. This protects one run and cannot protect
            an installer.
          </DialogDescription>
        </DialogHeader>
        {review.pending && <Pending>Checking the game and its saves…</Pending>}
        <Failure error={review.error} retry={review.reload} />
        {details && !review.error && (
          <>
            <dl className="grid min-w-0 grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm [overflow-wrap:anywhere]">
              <dt className="text-muted-foreground">Executable</dt>
              <dd>
                <bdi>{details.executable}</bdi>
              </dd>
              <dt className="text-muted-foreground">Read-only</dt>
              <dd>
                <bdi>{details.directory}</bdi> and all its contents
              </dd>
              <dt className="text-muted-foreground">Writable</dt>
              <dd>
                <bdi>{details.directory}/saves</bdi> including existing saves
              </dd>
            </dl>
            <div className="grid gap-2 text-sm [overflow-wrap:anywhere]">
              {guestAccess(details.platform, details.executable).map((line) => (
                <p key={line}>{line}</p>
              ))}
              <p className="text-muted-foreground">
                No Library profile, Overlay or force stop. Check the full paths in the next window.
              </p>
            </div>
            <Field orientation="horizontal">
              <Switch
                id={networkId}
                checked={network}
                disabled={action.pending || !!action.error}
                onCheckedChange={setNetwork}
              />
              <FieldLabel htmlFor={networkId}>{networkWarning}</FieldLabel>
            </Field>
          </>
        )}
        {action.pending && <Pending>Waiting for confirmation and sandbox startup…</Pending>}
        <Failure error={action.error} />
        <DialogFooter>
          <Button variant="ghost" disabled={action.pending} onClick={close}>
            {action.error ? 'Close' : 'Cancel'}
          </Button>
          {details && !review.error && !action.error && (
            <Button
              disabled={disabled || action.pending || review.pending}
              onClick={() =>
                void action.run(async () => {
                  await api.launchProtectedGame(details.ticket, network);
                  close();
                })
              }
            >
              Review full paths
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function protectedStatus(session: Session) {
  const run = session.protection;
  if (!run) return;
  if (session.lifetime === 'cleanup') return 'Check profile and sandbox file access, then retry cleanup.';
  const windows = run.platform === 'win32';
  if (session.lifetime === 'interrupted') {
    return windows
      ? 'Library restarted. Close Windows Sandbox and confirm discard before ending this session. Back up saves manually.'
      : 'REZICS Library restarted. Check that the sandbox has closed. Back up saves manually.';
  }
  if (run.failed) {
    return windows
      ? 'The Sandbox client failed. Check Windows Sandbox support. Close any Sandbox window before confirming. Back up saves manually.'
      : 'The sandbox or game exited with an error. Check Wayland and game compatibility. Back up saves manually.';
  }
  const network = run.network ? 'Host networking on, including LAN.' : 'Network off.';
  return windows
    ? `${network} In Sandbox, open C:\\Game\\${run.executable}. Save to C:\\Saves. Close Sandbox and confirm discard before finishing here.`
    : `${network} Close the game normally to finish and back up saves.`;
}
