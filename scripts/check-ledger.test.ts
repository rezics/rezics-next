import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  CHECK_LEDGER_DIRECTORY_ENV,
  checkLedgerDirectory,
  ledgerPath,
  mainCheckout,
  summarize,
  writeLedger,
  type CheckLedgerEntry,
} from './check-ledger.ts';
import { cleanTestEnvironment } from './test-support/check-environment.ts';

const repository = resolve(import.meta.dir, '..');

test('nested worker and remote commands keep the private ledger and drop inherited placement', () => {
  expect(
    cleanTestEnvironment({
      REZICS_CHECK_SLICE: 'outer.slice',
      REZICS_CHECK_RUN: 'outer-run',
      REZICS_STACK_LEASE: 'outer-lease',
      KERNEL_CHECK_REMOTE: '/outer/hosts.json',
      KERNEL_CHECK_ON_REMOTE: '1',
      REZICS_CHECK_LEDGER_DIR: '/private/ledger',
      PATH: '/bin',
    }),
  ).toEqual({ REZICS_CHECK_LEDGER_DIR: '/private/ledger', PATH: '/bin' });
});

test("ledger isolation: an explicit ledger directory (environment variable) receives entries instead of the main checkout's ledger, and the summary command reads from it", () => {
  const temporary = join(repository, '.temp');
  mkdirSync(temporary, { recursive: true });
  const directory = mkdtempSync(join(temporary, 'ledger-isolation-'));
  try {
    const checkout = mainCheckout(repository);
    const env = { ...process.env, [CHECK_LEDGER_DIRECTORY_ENV]: directory };
    const entry: CheckLedgerEntry = {
      runId: randomUUID(),
      argv: ['ledger-isolation-sentinel'],
      start: '2026-10-30T12:00:00.000Z',
      end: '2026-10-30T12:00:10.000Z',
      terminalStatus: 'passed',
    };
    const defaultPath = ledgerPath(entry, checkout, {});
    expect(existsSync(defaultPath)).toBe(false);
    writeLedger(entry, checkout, undefined, env);
    expect(checkLedgerDirectory(checkout, env)).toBe(directory);
    expect(JSON.parse(readFileSync(ledgerPath(entry, checkout, env), 'utf8'))).toEqual(entry);
    expect(existsSync(defaultPath)).toBe(false);
    const result = spawnSync(
      process.execPath,
      ['scripts/check-ledger.ts', 'summary', '--since', entry.start, '--until', entry.end!],
      { cwd: repository, encoding: 'utf8', env },
    );
    expect(result.status, result.stderr).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(Object.keys(summary.byCommandClass)).toEqual(['other']);
    expect(summary.byCommandClass.other.checkHours).toBeCloseTo(10 / 3600);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('ledger', () => {
  test('writes running and finished entries atomically under the UTC day', () => {
    const root = mkdtempSync(join(tmpdir(), 'check-ledger-'));
    try {
      const entry: CheckLedgerEntry = {
        runId: 'physical-1',
        argv: ['bun', 'test'],
        start: '2026-10-29T12:00:00.000Z',
        terminalStatus: 'running',
      };
      const file = join(root, '.temp/check-ledger/2026-10-29/physical-1.json');
      writeLedger(entry, root, undefined, {});
      expect(JSON.parse(readFileSync(file, 'utf8')).terminalStatus).toBe('running');
      entry.end = '2026-10-29T12:00:10.000Z';
      entry.terminalStatus = 'passed';
      writeLedger(entry, root, undefined, {});
      expect(JSON.parse(readFileSync(file, 'utf8')).terminalStatus).toBe('passed');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('clips running entries to the window and totals memory integral', () => {
    const entry: CheckLedgerEntry = {
      runId: 'r',
      argv: ['bun', 'test', 'scripts/a.test.ts'],
      start: '2026-10-29T00:00:00Z',
      terminalStatus: 'running',
      memoryGiBSeconds: 7200,
      samplingIntervalSeconds: 5,
      sampleCount: 10,
    };
    const result = summarize([entry], new Date('2026-10-29T00:00:05Z'), new Date('2026-10-29T00:00:10Z')) as any;
    expect(result.byCommandClass['script and control-plane tests'].checkHours).toBeCloseTo(5 / 3600);
    expect(result.byCommandClass['script and control-plane tests'].memoryGiBHours).toBeCloseTo(1);
    expect(result.limits.samplingIntervalSeconds).toBe(5);
  });

  test('placement memory: physical admission wait remains separate from wrapper and command execution phases', () => {
    const root = mkdtempSync(join(tmpdir(), 'check-ledger-placement-memory-'));
    try {
      const entry: CheckLedgerEntry = {
        runId: 'physical-placement-memory',
        logicalCheckId: 'logical-placement-memory',
        rerunNumber: 0,
        host: 'remote',
        argv: ['bun', 'test', 'scripts/worker-check.test.ts'],
        start: '2026-10-29T12:00:00.000Z',
        end: '2026-10-29T12:00:20.000Z',
        terminalStatus: 'passed',
        slotWaitSeconds: 3.25,
        phases: { command: 8.5, wrapperTotal: 20 },
        commandPhases: { compile: 6.25 },
      };
      writeLedger(entry, root, undefined, {});
      const recorded = JSON.parse(readFileSync(ledgerPath(entry, root, {}), 'utf8')) as CheckLedgerEntry;
      expect(recorded.slotWaitSeconds).toBe(3.25);
      expect(recorded.phases).toEqual({ command: 8.5, wrapperTotal: 20 });
      expect(recorded.commandPhases).toEqual({ compile: 6.25 });
      expect(recorded.slotWaitSeconds).toBeLessThan(recorded.phases!.wrapperTotal!);
      expect(recorded.phases!.command).toBeLessThan(recorded.phases!.wrapperTotal!);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
