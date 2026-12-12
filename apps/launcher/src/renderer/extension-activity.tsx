import { extensionActivityLimit, type ExtensionActivity, type WorkbenchDesktopApi } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { Failure, Pending, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';

type Props = { api: Pick<WorkbenchDesktopApi, 'listExtensionActivity' | 'clearExtensionActivity'> };

const actions: Record<ExtensionActivity['action'], string> = {
  review: 'Review extension',
  install: 'Install extension',
  enable: 'Enable extension',
  disable: 'Disable extension',
  remove: 'Remove extension',
  rollback: 'Roll back extension',
  configure: 'Change setting',
  quarantine: 'Set aside damaged record',
  pause: 'Start safe mode',
  resume: 'Exit safe mode',
  command: 'Run command',
  'read-mods': 'Read mods',
  'preview-mods': 'Preview mod change',
  'apply-mods': 'Apply mod change',
};

const outcomes: Record<ExtensionActivity['outcome'], string> = {
  completed: 'Completed',
  failed: 'Failed',
  timeout: 'Timed out',
  unavailable: 'Runtime unavailable',
  busy: 'Runtime busy',
  interrupted: 'Stopped for play',
  applied: 'Applied, refresh needed',
};

function History({ api }: Props) {
  const { data, error, reload, pending, accept } = useRemote(api.listExtensionActivity);
  return (
    <div className="stack">
      <p className="muted">
        This profile keeps the last {extensionActivityLimit} extension actions on this device. Command input, results
        and local paths stay out of this history.
      </p>
      <div className="actions">
        <Button size="sm" variant="outline" disabled={pending} onClick={reload}>
          Refresh activity
        </Button>
        <ConfirmAction
          label="Clear history"
          title="Clear local extension history?"
          description="This permanently removes all activity entries. Your extensions, settings and games stay in place."
          disabled={pending || (!error && !data?.length)}
          destructive
          confirm={async () => {
            await api.clearExtensionActivity();
            accept([]);
          }}
        />
      </div>
      {pending && <Pending>Reading activity…</Pending>}
      <Failure error={error} />
      {data?.length === 0 && !error && <p role="status">No extension activity yet.</p>}
      {!!data?.length && (
        <ol className="rows max-h-96 overflow-y-auto" aria-label="Recent extension actions">
          {data.map(({ at, action, target, outcome }, index) => (
            <li className="row-content" key={at + '-' + index}>
              <div className="row-text">
                <strong>{actions[action]}</strong>
                <MetaLine className="muted wrap-anywhere" items={[target, new Date(at).toLocaleString()]} />
              </div>
              <Badge variant={outcome === 'completed' || outcome === 'applied' ? 'secondary' : 'destructive'}>
                {outcomes[outcome]}
              </Badge>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function ExtensionActivityPanel({ api }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <NativeDisclosure label="Extension activity" onToggle={(event) => setOpen(event.currentTarget.open)}>
      {open && <History api={api} />}
    </NativeDisclosure>
  );
}
