import type { LauncherApi } from '@rezics/launcher-contract';
import type { PluginRpcHandlers } from '../rpc-types';
import { text } from '../rpc-values';

type LaunchDiagnosticsPort = Pick<LauncherApi, 'readLaunchReport' | 'launchDiagnosticText'>;

export function launchDiagnosticsDesktop(
  core: LaunchDiagnosticsPort,
  copyText: (text: string) => void,
): PluginRpcHandlers<'launch-diagnostics'> {
  return {
    readLaunchReport: (id) => core.readLaunchReport(text(id)),
    async readLastLaunchFailure(id) {
      const report = await core.readLaunchReport(text(id));
      const last = report?.terminalSummaries?.[0];
      if (
        report?.state !== 'failed' ||
        last?.state !== 'failed' ||
        last.exitCode !== report.exitCode ||
        last.issue !== report.issue?.kind
      )
        return null;
      const { finishedAt, state, exitCode, issue } = last;
      return {
        finishedAt,
        state,
        exitCode,
        ...(report.visualNovelSetup && { visualNovelSetup: report.visualNovelSetup }),
        ...(issue && { issue }),
        action: report.issue?.action ?? 'none',
      };
    },
    async copyLaunchDiagnostic(id) {
      const diagnostic = await core.launchDiagnosticText(text(id));
      if (diagnostic === null) return false;
      copyText(diagnostic);
      return true;
    },
  };
}
