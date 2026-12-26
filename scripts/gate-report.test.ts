import { describe, expect, test } from 'bun:test';
import {
  aggregateRemoteGateReports,
  decodeGateReport,
  MAX_GATE_REPORT_BYTES,
  type RemoteGateGroupReport,
  type Workspace,
  type WorkspaceOutcome,
} from './gate.ts';

const selected: Workspace = {
  name: '@fixture/selected',
  directory: 'apps/selected',
  checkScript: 'bun test',
};
function outcome(workspace: Workspace, host = 'check-a', passed = true): WorkspaceOutcome {
  return {
    name: workspace.name,
    directory: workspace.directory,
    host,
    passed,
    durationSeconds: 1.25,
    failingFiles: passed ? [] : ['test/failure.test.ts'],
    loadSensitiveTests: [],
  };
}

function unknownOutcome(workspace: Workspace): WorkspaceOutcome {
  return {
    name: workspace.name,
    directory: workspace.directory,
    host: 'unknown',
    passed: false,
    durationSeconds: 0,
    failingFiles: [],
    loadSensitiveTests: [],
  };
}

function rawReport(workspaces: unknown[]): string {
  return JSON.stringify({ workspaces });
}

function group(
  workspaceList: Workspace[],
  reportText: string | null,
  options: { exitCode?: number; groupIndex?: number; launched?: boolean } = {},
): RemoteGateGroupReport {
  return {
    groupIndex: options.groupIndex ?? 0,
    workspaces: workspaceList,
    exitCode: options.exitCode ?? 0,
    report: decodeGateReport(reportText),
    launched: options.launched ?? true,
  };
}

describe('remote gate group report accounting', () => {
  test('zero exit without a report fails closed and records every selected workspace as unknown', () => {
    const result = aggregateRemoteGateReports([group([selected], null)]);

    expect(result.exitCode).toBe(1);
    expect(result.errors).toContain('group 1: result report is missing');
    expect(result.result.workspaces).toEqual([unknownOutcome(selected)]);
  });

  test('malformed, empty, partial, and oversized reports cannot pass a zero exit', () => {
    const cases = [
      { label: 'malformed JSON', text: '{' },
      { label: 'empty report', text: '' },
      { label: 'partial workspaces', text: rawReport([]) },
      { label: 'oversized report', text: ' '.repeat(MAX_GATE_REPORT_BYTES + 1) },
    ];

    for (const { label, text } of cases) {
      const result = aggregateRemoteGateReports([group([selected], text)]);
      expect(result.exitCode, label).toBe(1);
      expect(result.result.workspaces, label).toEqual([unknownOutcome(selected)]);
    }
  });

  test('invalid outcome types fail closed', () => {
    const invalid = { ...outcome(selected), passed: 'true' };
    const result = aggregateRemoteGateReports([group([selected], rawReport([invalid]))]);

    expect(result.exitCode).toBe(1);
    expect(result.result.workspaces).toEqual([unknownOutcome(selected)]);
  });

  test('duplicate and unexpected outcomes fail closed', () => {
    const duplicate = outcome(selected);
    const cases = [
      [duplicate, duplicate],
      [outcome(selected), outcome({ ...selected, directory: 'packages/unexpected' })],
    ];

    for (const workspaces of cases) {
      const result = aggregateRemoteGateReports([group([selected], rawReport(workspaces))]);
      expect(result.exitCode).toBe(1);
      expect(result.result.workspaces).toEqual([unknownOutcome(selected)]);
    }
  });

  test('an outcome returned by the other group cannot satisfy this group', () => {
    const other: Workspace = {
      name: '@fixture/other',
      directory: 'packages/other',
      checkScript: 'bun test',
    };
    const result = aggregateRemoteGateReports([
      group([selected], rawReport([outcome(other)]), { groupIndex: 0 }),
      group([other], rawReport([outcome(other, 'check-b')]), { groupIndex: 1 }),
    ]);

    expect(result.exitCode).toBe(1);
    expect(result.result.workspaces).toEqual([unknownOutcome(selected), outcome(other, 'check-b')]);
  });

  test('an unexpected group result fails closed even with complete workspace outcomes', () => {
    const report = JSON.stringify({ workspaces: [outcome(selected)], unrelated: { passed: true } });
    const result = aggregateRemoteGateReports([group([selected], report)]);
    expect(result.exitCode).toBe(1);
    expect(result.result.workspaces).toEqual([unknownOutcome(selected)]);
  });

  test('a complete report succeeds when the other group has no assigned work', () => {
    const result = aggregateRemoteGateReports([
      group([selected], rawReport([outcome(selected)])),
      group([], null, { groupIndex: 1, launched: false }),
    ]);
    expect(result.exitCode).toBe(0);
    expect(result.result).toEqual({ workspaces: [outcome(selected)] });
  });

  test('an empty gate cannot qualify a release', () => {
    const result = aggregateRemoteGateReports([group([], null, { launched: false })]);

    expect(result.exitCode).toBe(1);
    expect(result.errors).toContain('No workspace outcomes were established');
  });

  test('a valid failure report keeps its native outcome and exit code', () => {
    const result = aggregateRemoteGateReports([
      group([selected], rawReport([outcome(selected, 'check-a', false)]), { exitCode: 7 }),
    ]);

    expect(result.exitCode).toBe(7);
    expect(result.result.workspaces).toEqual([outcome(selected, 'check-a', false)]);
  });
});
