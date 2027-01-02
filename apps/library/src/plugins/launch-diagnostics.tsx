import {
  launchDiagnosticsPlugin,
  type Instance,
  type LaunchIssue,
  type LaunchReport,
  type LaunchSummary,
} from '@rezics/launcher-contract';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
import { CircleAlert, X } from 'lucide-react';
import { createContext, useContext, useCallback, useEffect, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../renderer/actions';
import type { DesktopApi } from '../shared/desktop';

const stateLabel: Record<LaunchReport['state'], string> = {
  running: 'Running',
  exited: 'Exited',
  failed: 'Failed',
};
const outputClass =
  'max-h-96 overflow-auto rounded-lg bg-muted/40 p-3 text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]';

const recoveryPanels: Record<
  Exclude<LaunchIssue['action'], 'none'>,
  { panel: string; label: string; focus: string }
> = {
  presets: { panel: 'presets', label: 'Review presets', focus: 'vn-launch-presets' },
  account: { panel: 'overview', label: 'Open Minecraft accounts', focus: 'minecraft-account' },
  settings: { panel: 'settings', label: 'Open instance settings', focus: 'minecraft-settings-heading' },
  mods: { panel: 'mods', label: 'Open mods', focus: 'minecraft-mods-target' },
  thunderstore: { panel: 'thunderstore', label: 'Open mod profiles', focus: 'mod-profiles' },
  packs: { panel: 'packs', label: 'Open packs', focus: 'minecraft-packs-heading' },
  repair: { panel: 'overview', label: 'Open installation', focus: 'minecraft-preparation-heading' },
  'open-source-repair': { panel: 'logs', label: 'Go to game repair', focus: 'open-source-repair' },
  saves: { panel: 'saves', label: 'Open save history', focus: 'saves-heading' },
};

export const LaunchPresetNames = createContext<ReadonlyMap<string, string> | null>(null);

type NovelSetup = LaunchReport['visualNovelSetup'];

function AttemptSetup({ setup }: { setup: NonNullable<NovelSetup> }) {
  const names = useContext(LaunchPresetNames);
  if (!setup.presetId) return <>Direct launch</>;
  if (!names) return <>Launch preset</>;
  const name = names.get(setup.presetId);
  return name ? (
    <>
      Preset (current name) · <bdi>{name}</bdi>
    </>
  ) : (
    <>Preset no longer saved</>
  );
}

function recoveryPanel(instance: Instance, action: LaunchIssue['action'] | undefined, setup?: NovelSetup) {
  if (instance.kind === 'visual-novel') {
    const destination = action && action !== 'none' ? action : setup && (setup.presetId ? 'presets' : 'settings');
    if (destination === 'presets') return recoveryPanels.presets;
    if (destination === 'settings') return { panel: 'settings', label: 'Review settings', focus: 'vn-game-settings' };
  }
  if (!action || action === 'none' || action === 'presets') return;
  if (action === 'thunderstore')
    return instance.kind === 'local' && !instance.openSource ? recoveryPanels[action] : undefined;
  if (action === 'open-source-repair') return instance.openSource ? recoveryPanels[action] : undefined;
  if (action === 'saves' || instance.kind === 'minecraft') return recoveryPanels[action];
}

const issueLabel: Record<LaunchIssue['kind'], string> = {
  account: 'Account',
  java: 'Java runtime',
  memory: 'Memory',
  installation: 'Installation',
  mods: 'Mods',
  modpack: 'Modpack',
  thunderstore: 'BepInEx profile',
  saves: 'Save restore',
  executable: 'Game executable',
  'open-source-game': 'Open-source game files',
  crash: 'Crash report',
  unknown: 'Unclassified',
};
const launchTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });

function LaunchOutcome({ label, summary }: { label: string; summary: LaunchSummary }) {
  const finished = new Date(summary.finishedAt);
  return (
    <li className="grid min-w-0 gap-1 py-2 sm:py-0 sm:pe-3 sm:not-first:ps-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{label}</span>
        <Badge variant={summary.state === 'failed' ? 'destructive' : 'secondary'}>{stateLabel[summary.state]}</Badge>
      </div>
      <time className="text-xs text-muted-foreground" dateTime={finished.toISOString()}>
        {launchTime.format(finished)}
      </time>
      {summary.exitCode !== null && <p className="text-xs">Exit code {summary.exitCode}</p>}
      {summary.issue && <p className="text-xs">{issueLabel[summary.issue]}</p>}
    </li>
  );
}

function LaunchComparison({ latest, previous }: { latest: LaunchSummary; previous: LaunchSummary }) {
  const changed =
    latest.state !== previous.state || latest.exitCode !== previous.exitCode || latest.issue !== previous.issue;
  return (
    <section className="grid min-w-0 gap-2 border-t border-border pt-3" aria-labelledby="launch-comparison-heading">
      <h3 id="launch-comparison-heading" className="text-sm font-medium">
        Recent launch outcomes
      </h3>
      <p className="text-xs text-muted-foreground">
        {changed ? 'The recorded outcome changed.' : 'The recorded outcomes match.'}
      </p>
      <ol className="grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <LaunchOutcome label="Latest launch" summary={latest} />
        <LaunchOutcome label="Previous launch" summary={previous} />
      </ol>
    </section>
  );
}

function useLaunchReportChanges(
  api: Pick<DesktopApi, 'onLaunchReportChanged'>,
  instanceId: string,
  reload: () => void,
) {
  useEffect(
    () =>
      api.onLaunchReportChanged((id) => {
        if (id === instanceId) reload();
      }),
    [api, instanceId, reload],
  );
}

export function LastLaunchFailure({
  api,
  instance,
  selectPanel,
  primaryAction,
}: {
  api: Pick<DesktopApi, 'readLastLaunchFailure' | 'onLaunchReportChanged'>;
  instance: Instance;
  selectPanel: (panel: string, focusId: string) => void;
  primaryAction?: LaunchIssue['action'] | undefined;
}) {
  const { id } = instance;
  const load = useCallback(() => api.readLastLaunchFailure(id), [api, id]);
  const { data, pending, error, reload } = useRemote(load);
  useLaunchReportChanges(api, id, reload);
  const key = 'rezics.library.dismissed-failure.' + id;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  });
  if (pending || error || !data || dismissed === String(data.finishedAt)) return null;
  const setup = instance.kind === 'visual-novel' ? data.visualNovelSetup : undefined;
  const recovery =
    primaryAction && primaryAction === data.action ? undefined : recoveryPanel(instance, data.action, setup);
  const finished = new Date(data.finishedAt);
  function dismiss(time: number) {
    setDismissed(String(time));
    try {
      window.localStorage.setItem(key, String(time));
    } catch {
      /* Keep this dismissal for the current view. */
    }
  }
  return (
    <section
      aria-label="Last launch failure"
      className="relative flex flex-wrap items-center gap-2 border-s-2 border-destructive ps-3 pe-10"
    >
      <div role="status" className="min-w-0 flex-[1_1_15rem]">
        <p className="flex items-center gap-2 font-medium text-sm">
          <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" />
          Last launch failed{data.issue && ' · ' + issueLabel[data.issue]}
        </p>
        {setup && (
          <p className="text-sm wrap-anywhere">
            <AttemptSetup setup={setup} />
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {data.exitCode !== null && 'Exit code ' + data.exitCode + ' · '}
          <time dateTime={finished.toISOString()}>{launchTime.format(finished)}</time>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {recovery && (
          <Button size="sm" variant="outline" onClick={() => selectPanel(recovery.panel, recovery.focus)}>
            {recovery.label}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => selectPanel('logs', 'launch-log-heading')}>
          View launch log
        </Button>
      </div>
      <Button
        size="icon-sm"
        variant="ghost"
        className="absolute end-0 top-0"
        aria-label="Dismiss launch failure"
        title="Dismiss launch failure"
        onClick={() => dismiss(data.finishedAt)}
      >
        <X />
      </Button>
    </section>
  );
}

function LaunchDiagnostics({
  api,
  instance,
  running,
  selectPanel,
}: {
  api: Pick<DesktopApi, 'readLaunchReport' | 'copyLaunchDiagnostic' | 'onLaunchReportChanged'>;
  instance: Instance;
  running: boolean;
  selectPanel: (panel: string, focusId: string) => void;
}) {
  const instanceId = instance.id;
  const load = useCallback(() => api.readLaunchReport(instanceId), [api, instanceId, running]);
  const { data, error, pending, reload } = useRemote(load);
  useLaunchReportChanges(api, instanceId, reload);
  const copy = useAction();
  const [copied, setCopied] = useState(false);
  const issue = data?.issue;
  const [latest, previous] = data?.terminalSummaries ?? [];
  const setup = instance.kind === 'visual-novel' ? data?.visualNovelSetup : undefined;
  const notStarted =
    data?.state === 'failed' &&
    issue?.kind === 'executable' &&
    data.exitCode === null &&
    data.signal === null &&
    !data.output;
  const recovery =
    recoveryPanel(instance, issue?.action, data?.state === 'failed' ? setup : undefined) ??
    (instance.kind === 'local' && !instance.openSource && data?.state === 'failed' && (notStarted || data.outputSuppressed)
      ? { panel: 'settings', label: notStarted ? 'Locate game' : 'Review launch arguments', focus: 'local-settings-heading' }
      : undefined);

  return (
    <section className="grid min-w-0 gap-3" aria-labelledby="launch-log-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="launch-log-heading" className="text-base font-semibold" tabIndex={-1}>
            Launch log
          </h2>
          {data && (
            <Badge variant={data.state === 'failed' ? 'destructive' : 'secondary'}>{stateLabel[data.state]}</Badge>
          )}
        </div>
        <div className="actions">
          {data && (
            <Button
              variant="outline"
              size="sm"
              disabled={copy.pending}
              onClick={() => {
                setCopied(false);
                void copy.run(async () => {
                  if (!(await api.copyLaunchDiagnostic(instanceId))) throw new Error('No launch report is available.');
                  setCopied(true);
                });
              }}
            >
              Copy diagnostics
            </Button>
          )}
          <Button variant="outline" size="sm" disabled={pending} onClick={reload}>
            Refresh
          </Button>
        </div>
      </div>
      <Failure error={error} retry={reload} />
      <Failure error={copy.error} />
      {copied && (
        <p className="text-sm text-muted-foreground" role="status">
          Diagnostics copied.
        </p>
      )}
      {pending && data === undefined && <Pending>Reading launch log…</Pending>}
      {data === null && !pending && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No launch recorded</EmptyTitle>
            <EmptyDescription>Start this instance to see its output and exit status.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {data && (
        <>
          {setup && (
            <div className="grid gap-1 text-sm wrap-anywhere">
              <strong>
                <AttemptSetup setup={setup} />
              </strong>
              {data.state === 'failed' && !issue && (
                <p>
                  {setup.presetId
                    ? 'The exit status alone doesn’t identify the cause. Review available presets or use direct launch before trying again.'
                    : 'The exit status alone doesn’t identify the cause. Check the executable and working folder before trying again.'}
                </p>
              )}
            </div>
          )}
          {notStarted && (
            <p className="text-sm text-muted-foreground">The game did not start. No exit code was recorded.</p>
          )}
          <Failure error={issue?.summary ?? data.error} />
          {issue && data.error && data.error !== issue.summary && (
            <p className="wrap-anywhere text-sm text-muted-foreground">{data.error}</p>
          )}
          {recovery && (
            <div>
              <Button size="sm" variant="outline" onClick={() => selectPanel(recovery.panel, recovery.focus)}>
                {recovery.label}
              </Button>
            </div>
          )}
          {(data.exitCode !== null || data.signal !== null || data.truncated) && (
            <p className="text-xs text-muted-foreground">
              {data.exitCode !== null && `Exit code ${data.exitCode}`}
              {data.signal !== null && `Stopped by ${data.signal}`}
              {data.truncated && `${data.exitCode !== null || data.signal !== null ? ' · ' : ''}Recent output only`}
            </p>
          )}
          {latest && previous && <LaunchComparison latest={latest} previous={previous} />}
          {data.crashReport && (
            <section className="grid min-w-0 gap-2" aria-labelledby="minecraft-crash-report-heading">
              <h3 id="minecraft-crash-report-heading" className="text-sm font-medium">
                Minecraft crash report
              </h3>
              <pre className={outputClass} aria-label="Minecraft crash report excerpt" tabIndex={0}>
                {data.crashReport.text}
              </pre>
              {data.crashReport.truncated && (
                <p className="text-xs text-muted-foreground">Only the start of the report is shown.</p>
              )}
            </section>
          )}
          {notStarted ? null : data.outputSuppressed ? (
            <p className="text-sm text-muted-foreground">
              Launcher skipped output capture because the game could print its launch arguments.
              {instance.kind === 'local' && data.state === 'failed' &&
                ' Check each argument in Settings, save your changes and choose Play to try again.'}
            </p>
          ) : data.output ? (
            <pre className={outputClass} aria-label="Game process output" tabIndex={0}>
              {data.output}
            </pre>
          ) : (
            <p className="text-sm text-muted-foreground">The process produced no readable output.</p>
          )}
        </>
      )}
    </section>
  );
}

export const launchDiagnosticsFrontend = {
  manifest: launchDiagnosticsPlugin,
  panels: {
    logs: { label: 'Logs', Component: LaunchDiagnostics },
  },
} as const;
