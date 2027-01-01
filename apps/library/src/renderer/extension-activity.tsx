import { extensionActivityLimit, type ExtensionActivity, type WorkbenchDesktopApi } from '@rezics/launcher-contract';
import { MetaLine } from '@rezics/ui/meta-line';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import type { DesktopApi } from '../shared/desktop';
import { useState, useEffect } from 'react';
import { Failure, Pending, useRemote } from './actions';
import { ConfirmAction } from './confirm-action';

type Props = {
  api: Pick<
    DesktopApi,
    'listExtensionActivity' | 'clearExtensionActivity' | 'copyExtensionDiagnostic' | 'onExtensionActivityChanged'
  >;
};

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
  syntax: 'Invalid JavaScript',
  wasm: 'Invalid WebAssembly',
  script: 'Script error',
  json: 'Invalid JSON',
  size: 'Size limit',
  timeout: 'Timed out',
  unavailable: 'Runtime unavailable',
  busy: 'Runtime busy',
  interrupted: 'Stopped for play',
  applied: 'Applied, refresh needed',
};

const guidance: Record<Exclude<ExtensionActivity['outcome'], 'completed'>, string> = {
  failed: 'Check the selected game, enabled dependencies and extension permissions before trying again.',
  syntax: 'Check the JavaScript syntax and size. Review the corrected extension file again.',
  wasm: 'Check the module’s memory limits and run signature. Remove imports and startup functions.',
  script: 'Check the provider code and memory use with a small example input.',
  json: 'Return a JSON value. A command must return a string.',
  size: 'Reduce the input or output size. Try a smaller selection.',
  timeout: 'Reduce the work per call. Disable the extension or roll back if it keeps timing out.',
  busy: 'Wait for other extension actions to finish and try again.',
  unavailable: 'Retry once. If the runtime remains unavailable, repair the REZICS Library installation.',
  interrupted: 'Game startup stopped this operation. Refresh mods after closing the game.',
  applied: 'The change reached disk. Refresh mods before attempting further changes.',
};
function Diagnostic({
  record,
  copy,
}: {
  record: ExtensionActivity;
  copy: WorkbenchDesktopApi['copyExtensionDiagnostic'];
}) {
  const [status, setStatus] = useState<'copied' | 'manual'>();
  const { at, action, target, outcome } = record;
  const text = JSON.stringify({ at, action, target, outcome });
  if (outcome === 'completed') return null;
  return (
    <div className="grid gap-2">
      <p>{guidance[outcome]}</p>
      <div className="actions">
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await copy(record);
              setStatus('copied');
            } catch {
              setStatus('manual');
            }
          }}
        >
          Copy diagnostic
        </Button>
        <span className="muted" role="status">
          {status === 'copied'
            ? 'Copied time, action, target and result.'
            : status === 'manual'
              ? 'Select and copy the record below.'
              : 'Includes time, action, target and result.'}
        </span>
      </div>
      {status === 'manual' && <code className="text-xs wrap-anywhere select-all">{text}</code>}
    </div>
  );
}

function History({ api }: Props) {
  const { data, error, reload, pending } = useRemote(api.listExtensionActivity);
  useEffect(() => api.onExtensionActivityChanged(reload), [api, reload]);
  const [query, search] = useState('');
  const [issues, filter] = useState(false);
  const term = query.toLowerCase().trim();
  const rows = (data ?? []).filter(
    (row) =>
      (!issues || row.outcome !== 'completed') &&
      [row.target, actions[row.action], outcomes[row.outcome], row.outcome].some((text) =>
        text?.toLowerCase().includes(term),
      ),
  );
  return (
    <div className="stack">
      <p className="muted">
        This profile keeps the last {extensionActivityLimit} extension actions on this device. Command input, results
        and local paths stay out of this history.
      </p>
      <div className="actions">
        {!!data?.length && (
          <>
            <Input
              type="search"
              name="extension-activity-filter"
              aria-label="Filter extension activity"
              className="min-w-0 flex-[1_1_14rem]"
              value={query}
              onChange={(event) => search(event.target.value)}
              placeholder="Filter activity"
            />
            <label className="actions text-sm">
              <Checkbox checked={issues} onCheckedChange={filter} />
              Only problems
            </label>
          </>
        )}
        <ConfirmAction
          label="Clear history"
          title="Clear local extension history?"
          description="This permanently removes all activity entries. Your extensions, settings and games stay in place."
          disabled={pending || (!error && !data?.length)}
          destructive
          confirm={async () => {
            await api.clearExtensionActivity();
            filter(false);
            search('');
          }}
        />
      </div>
      {pending && <Pending>Reading activity…</Pending>}
      <Failure error={error} retry={reload} />
      {data?.length === 0 && !error && <p role="status">No extension activity yet.</p>}
      {!!data?.length && !rows.length && <p role="status">No actions match these filters.</p>}
      {rows.length > 0 && (
        <ol className="max-h-[26rem] divide-y overflow-y-auto" aria-label="Recent extension actions">
          {rows.map(({ at, action, target, outcome }, index) => {
            const title = (
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <strong>{actions[action]}</strong>
                <Badge variant={outcome === 'completed' || outcome === 'applied' ? 'secondary' : 'destructive'}>
                  {outcomes[outcome]}
                </Badge>
              </span>
            );
            return (
              <li className="min-w-0 py-2 text-sm" key={[at, action, target, outcome, rows.length - index].join('-')}>
                {outcome === 'completed' ? (
                  title
                ) : (
                  <NativeDisclosure label={title}>
                    <Diagnostic record={{ at, action, target, outcome }} copy={api.copyExtensionDiagnostic} />
                  </NativeDisclosure>
                )}
                <MetaLine className="muted wrap-anywhere" items={[target, new Date(at).toLocaleString()]} />
              </li>
            );
          })}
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
