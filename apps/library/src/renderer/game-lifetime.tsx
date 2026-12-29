import type { LauncherApi, Session } from '@rezics/launcher-contract';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Button } from '@rezics/ui/shadcn/button';
import { Failure, useAction } from './actions';
import { protectedStatus } from './protected-play';
import { ConfirmAction } from './confirm-action';

export type TrackingMode = 'direct' | NonNullable<Parameters<LauncherApi['launch']>[1]>;

const options = [
  { value: 'direct', label: 'Track game process' },
  { value: 'handoff', label: 'Track child processes' },
  { value: 'confirm', label: 'Confirm manually' },
];

export function LifetimeChoice({
  mode,
  disabled,
  change,
}: {
  mode: TrackingMode;
  disabled: boolean;
  change: (value: TrackingMode) => void;
}) {
  return (
    <Select
      items={options}
      value={mode}
      disabled={disabled}
      onValueChange={(value) => {
        if (value === 'direct' || value === 'handoff' || value === 'confirm') change(value);
      }}
    >
      <SelectTrigger aria-label="Game session tracking" size="sm" className="min-w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

const status = {
  sandbox: 'Close the game and its sandbox normally.',
  job: 'Tracking this launch and its child processes. Close the game and any helpers normally.',
  manual: 'Close the starting program and game. Confirm here when both are closed.',
  confirm: 'The starting program closed. Confirm when you finish playing.',
  cleanup: 'The game closed. Check Library profile access and retry to finish the session.',
  lost: 'Tracking was interrupted. Check that the game and its helpers have closed.',
  interrupted: 'REZICS Library restarted during play. Check that the game and its helpers have closed.',
};

export function LifetimeStatus({
  session,
  name,
  api,
}: {
  session: Session;
  name: string;
  api: Pick<LauncherApi, 'confirmGameClosed'>;
}) {
  const action = useAction();
  if (!session.lifetime) return null;
  if (session.protection) {
    const windows = session.protection.platform === 'win32';
    return (
      <>
        <p role={session.protection.failed ? 'alert' : 'status'} className="text-xs">
          {protectedStatus(session)}
        </p>
        {!session.pid && (
          <Button
            variant="outline"
            size="sm"
            disabled={action.pending}
            onClick={() => void action.run(() => api.confirmGameClosed(session.sessionId))}
          >
            {session.lifetime === 'cleanup' ? 'Retry finish' : windows ? 'Sandbox is closed' : 'Finish session'}
          </Button>
        )}
        <Failure error={action.error} />
      </>
    );
  }
  const interrupted = session.lifetime === 'interrupted';
  const cleanup = session.lifetime === 'cleanup';
  return (
    <>
      <p role="status" className="text-xs text-muted-foreground">
        {status[session.lifetime]}
      </p>
      {!session.pid && (
        <ConfirmAction
          label={cleanup ? 'Retry finish' : 'Game is closed'}
          title={cleanup ? `Finish tracking ${name}?` : `Finished playing ${name}?`}
          description={
            cleanup
              ? 'Retry clearing the session record so Launcher can finish the automatic backup and record measured play time if enabled.'
              : interrupted
                ? 'Confirm only after all game processes have closed. This clears the interrupted session. Back up saves manually. No play time will be recorded.'
                : 'Confirm only after the game and its helpers have closed and finished saving. This ends tracking and starts the automatic backup. Manual confirmation records no play time.'
          }
          confirm={() => api.confirmGameClosed(session.sessionId)}
        />
      )}
    </>
  );
}
