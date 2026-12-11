import { expect, test } from 'bun:test';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { connectPool } from './app-server.ts';
import { type ManagerSpec } from './managers.ts';
import { authenticatedManager } from './priority-authority.ts';
import { launchCommand, workerEnvironment } from './launch.ts';
import type { Pool } from './types.ts';
import { temporaryDirectory } from './test-support.ts';
import { openDb } from './db.ts';

const capturedKeys = [
  'PATH',
  'HOME',
  'CODEX_HOME',
  'CODEX_SESSION_ID',
  'CODEX_THREAD_ID',
  'CLAUDE_CONFIG_DIR',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDECODE',
  'CLAUDE_PARENT_ONLY_HINT',
  'CLAUDE_CUSTOM_RUNTIME_HINT',
  'GOAL_MANAGER',
  'GOAL_TASK_ID',
  'GOAL_ATTEMPT',
  'GOAL_CHECK_WAIT_FILE',
  'GOAL_MAIN_CHECKOUT',
  'GOAL_LOCAL_CONFIG',
  'GOAL_STATE_DIRECTORY',
  'FAKE_PROVIDER_CAPTURE',
];

const fakeCodex = String.raw`#!/usr/bin/env bun
const { appendFileSync, readFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
const keys = ${JSON.stringify(capturedKeys)};
function environment() {
  const value = {};
  for (const key of keys) if (process.env[key] !== undefined) value[key] = process.env[key];
  return value;
}
function record(value) {
  appendFileSync(process.env.FAKE_PROVIDER_CAPTURE, JSON.stringify(value) + String.fromCharCode(10));
}
if (args[0] !== 'app-server') {
  const resumed = args[0] === 'resume';
  record({ kind: resumed ? 'codex-viewer' : 'codex-worker', argv: args, env: environment() });
  const resume = args.indexOf('resume');
  const threadId = resumed
    ? args[resume + 1]
    : process.env.GOAL_TASK_ID && process.env.GOAL_ATTEMPT
      ? 'worker-session:' + process.env.GOAL_TASK_ID + ':' + process.env.GOAL_ATTEMPT
      : '';
  if (threadId) {
    const code = "const fs=require('node:fs');const keys=" + JSON.stringify(keys) + ";const env={};for(const key of keys)if(process.env[key]!==undefined)env[key]=process.env[key];fs.appendFileSync(process.env.FAKE_PROVIDER_CAPTURE,JSON.stringify({kind:'codex-tool',env})+String.fromCharCode(10))";
    const result = spawnSync(process.execPath, ['-e', code], { env: { ...process.env, CODEX_THREAD_ID: threadId } });
    if (result.status !== 0) process.exit(result.status || 1);
  }
  process.exit(0);
}
record({ kind: 'codex-app-server', argv: args, env: environment() });
const listen = new URL(args[args.indexOf('--listen') + 1]);
if (listen.protocol !== 'ws:' || listen.hostname !== '127.0.0.1') process.exit(3);
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(listen.port || 0),
  fetch(request, server) {
    if (new URL(request.url).pathname === '/readyz') return new Response('ok');
    return server.upgrade(request) ? undefined : new Response('upgrade required', { status: 426 });
  },
  websocket: {
    message(ws, data) {
      const message = JSON.parse(String(data));
      if (message.id === undefined) return;
      const p = message.params || {};
      record({ kind: 'codex-rpc', method: message.method, params: p });
      let result = {};
      if (message.method === 'thread/start') result = { thread: { id: 'thread-' + crypto.randomUUID() } };
      else if (message.method === 'thread/resume') {
        const activeTurnId = readFileSync(process.env.FAKE_PROVIDER_CAPTURE, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((line) => JSON.parse(line))
          .filter((entry) => entry.kind === 'codex-turn' && entry.threadId === p.threadId)
          .at(-1)?.turnId;
        result = { thread: { id: p.threadId, turns: activeTurnId ? [{ id: activeTurnId, status: 'inProgress' }] : [] } };
      }
      else if (message.method === 'thread/goal/set') result = { goal: { status: p.status, tokensUsed: 0, timeUsedSeconds: 0, tokenBudget: p.tokenBudget ?? 1000 } };
      else if (message.method === 'thread/goal/get') result = { goal: { status: 'active', tokensUsed: 0, timeUsedSeconds: 0, tokenBudget: 1000 } };
      else if (message.method === 'turn/start') {
        const turnId = 'turn-' + crypto.randomUUID();
        record({ kind: 'codex-turn', threadId: p.threadId, turnId });
        result = { turn: { id: turnId } };
      }
      ws.send(JSON.stringify({ id: message.id, result }));
    }
  }
});
process.stderr.write('readyz: http://127.0.0.1:' + server.port + '/readyz' + String.fromCharCode(10));
`;

function writeCodex(directory: string): string {
  mkdirSync(directory, { recursive: true });
  const executable = join(directory, 'codex');
  writeFileSync(executable, fakeCodex);
  chmodSync(executable, 0o755);
  return executable;
}

function captured(path: string): Record<string, any>[] {
  try {
    return readFileSync(path, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

function hostileEnvironment(capture: string, codexHome: string, claudeConfig: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: `${dirname(codexHome)}/bin:${process.env.PATH ?? ''}`,
    CODEX_HOME: '/inherited/wrong-codex-account',
    CODEX_SESSION_ID: 'inherited-old-codex-session',
    CODEX_THREAD_ID: 'inherited-old-codex-thread',
    CLAUDE_CONFIG_DIR: '/inherited/wrong-claude-account',
    CLAUDE_CODE_SESSION_ID: 'inherited-old-claude-session',
    CLAUDECODE: '1',
    CLAUDE_PARENT_ONLY_HINT: 'must-not-reach-another-provider',
    CLAUDE_CUSTOM_RUNTIME_HINT: 'must-not-reach-another-provider',
    GOAL_MANAGER: 'ambient-caller',
    GOAL_TASK_ID: 'ambient-task',
    GOAL_ATTEMPT: '91',
    GOAL_CHECK_WAIT_FILE: '/stale/check-wait',
    GOAL_MAIN_CHECKOUT: '/configured/checkout',
    GOAL_LOCAL_CONFIG: '/configured/local.json',
    GOAL_STATE_DIRECTORY: '/configured/state',
    FAKE_PROVIDER_CAPTURE: capture,
    CLAUDE_TEST_CONFIG: claudeConfig,
  };
}

function expectCleanCodexProcess(env: NodeJS.ProcessEnv, codexHome: string, expectedManager?: string): void {
  expect(env.CODEX_HOME).toBe(codexHome);
  expect(env.CODEX_SESSION_ID).toBeUndefined();
  expect(env.CODEX_THREAD_ID).toBeUndefined();
  expect(env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
  expect(env.CLAUDE_CONFIG_DIR).toBeUndefined();
  expect(env.CLAUDE_PARENT_ONLY_HINT).toBeUndefined();
  expect(env.CLAUDE_CUSTOM_RUNTIME_HINT).toBeUndefined();
  expect(env.CLAUDE_TEST_CONFIG).toBeUndefined();
  expect(env.CLAUDECODE).toBeUndefined();
  expect(env.GOAL_MANAGER).toBe(expectedManager);
  expect(env.GOAL_TASK_ID).toBeUndefined();
  expect(env.GOAL_ATTEMPT).toBeUndefined();
  expect(env.GOAL_CHECK_WAIT_FILE).toBeUndefined();
  expect(env.GOAL_MAIN_CHECKOUT).toBe('/configured/checkout');
  expect(env.GOAL_LOCAL_CONFIG).toBe('/configured/local.json');
  expect(env.GOAL_STATE_DIRECTORY).toBe('/configured/state');
  expect(env.PATH).toContain(dirname(codexHome));
}

async function withEnvironment<T>(overrides: NodeJS.ProcessEnv, run: () => Promise<T>): Promise<T> {
  const owned = new Set([
    ...Object.keys(process.env).filter(
      (key) => key.startsWith('CLAUDE_') || key.startsWith('CODEX_') || key === 'CLAUDECODE',
    ),
    'GOAL_MANAGER',
    'GOAL_TASK_ID',
    'GOAL_ATTEMPT',
    'GOAL_CHECK_WAIT_FILE',
    ...Object.keys(overrides),
  ]);
  const before = new Map([...owned].map((key) => [key, process.env[key]]));
  for (const key of owned) delete process.env[key];
  for (const [key, value] of Object.entries(overrides)) if (value !== undefined) process.env[key] = value;
  try {
    return await run();
  } finally {
    for (const key of owned) delete process.env[key];
    for (const [key, value] of before) if (value !== undefined) process.env[key] = value;
  }
}

test('a real Codex pool app-server starts with only its selected account and no ambient provider or Goal identity', async () => {
  const temporary = temporaryDirectory();
  const capturePath = join(temporary.path, 'provider.jsonl');
  const executable = writeCodex(join(temporary.path, 'bin'));
  const poolHome = join(temporary.path, 'accounts', 'codex');
  const parent = hostileEnvironment(capturePath, poolHome, join(temporary.path, 'claude'));
  let server: Awaited<ReturnType<typeof connectPool>> | undefined;
  try {
    server = await connectPool({ id: 'pool', codexHome: poolHome, executable }, undefined, parent);
    const record = captured(capturePath).find((value) => value.kind === 'codex-app-server');
    expect(record).toBeDefined();
    expectCleanCodexProcess(record!.env, poolHome);
    expect(await server.request('test/ping', {})).toEqual({});
    expect(parent.CODEX_THREAD_ID).toBe('inherited-old-codex-thread');
    expect(parent.CLAUDE_CODE_SESSION_ID).toBe('inherited-old-claude-session');
    expect(parent.GOAL_MANAGER).toBe('ambient-caller');
  } finally {
    await server?.close();
    temporary.close();
  }
}, 10_000);

test('a fresh worker child receives only its current task and attempt while its provider establishes a session', () => {
  const temporary = temporaryDirectory();
  const capturePath = join(temporary.path, 'worker-provider.jsonl');
  const executable = writeCodex(join(temporary.path, 'bin'));
  const codexHome = join(temporary.path, 'accounts', 'codex-worker');
  const parent = hostileEnvironment(capturePath, codexHome, join(temporary.path, 'accounts', 'claude'));
  const pool: Pool = {
    name: 'codex-worker-fixture',
    cli: 'codex',
    classes: ['default'],
    configDirectory: codexHome,
    command: executable,
    allowanceKey: 'codex-worker-fixture',
    policy: { weight: 1, reservePercent: 0, allowUnknown: true, maxAgeMs: 60_000 },
  };
  try {
    const env = workerEnvironment(
      pool,
      {
        GOAL_TASK_ID: 'task:owned-worker',
        GOAL_ATTEMPT: '7',
        GOAL_CHECK_WAIT_FILE: '/current/check-wait',
      },
      parent,
      temporary.path,
    );
    const result = spawnSync(executable, ['exec', '--json'], {
      cwd: temporary.path,
      env,
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(result.status).toBe(0);
    const worker = captured(capturePath).find((value) => value.kind === 'codex-worker');
    expect(worker?.env).toMatchObject({
      CODEX_HOME: codexHome,
      GOAL_TASK_ID: 'task:owned-worker',
      GOAL_ATTEMPT: '7',
      GOAL_CHECK_WAIT_FILE: '/current/check-wait',
    });
    expect(worker?.env.PATH).toBe(env.PATH);
    expect(worker?.env.CODEX_THREAD_ID).toBeUndefined();
    expect(worker?.env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
    expect(worker?.env.CLAUDE_CUSTOM_RUNTIME_HINT).toBeUndefined();
    expect(worker?.env.GOAL_MANAGER).toBeUndefined();
    const tool = captured(capturePath).find((value) => value.kind === 'codex-tool');
    expect(tool?.env).toMatchObject({
      CODEX_THREAD_ID: 'worker-session:task:owned-worker:7',
      CODEX_HOME: codexHome,
      GOAL_TASK_ID: 'task:owned-worker',
      GOAL_ATTEMPT: '7',
      GOAL_CHECK_WAIT_FILE: '/current/check-wait',
    });
    expect(tool?.env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
    expect(parent.CODEX_THREAD_ID).toBe('inherited-old-codex-thread');
    expect(parent.CLAUDE_CODE_SESSION_ID).toBe('inherited-old-claude-session');
    expect(parent.GOAL_MANAGER).toBe('ambient-caller');
    expect(parent.GOAL_TASK_ID).toBe('ambient-task');
  } finally {
    temporary.close();
  }
});

const fakeClaude = String.raw`#!/usr/bin/env bun
const { appendFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
const keys = ${JSON.stringify(capturedKeys)};
function environment() {
  const value = {};
  for (const key of keys) if (process.env[key] !== undefined) value[key] = process.env[key];
  return value;
}
const resume = args.indexOf('--resume');
const sessionId = resume === -1 ? crypto.randomUUID() : args[resume + 1];
appendFileSync(process.env.FAKE_PROVIDER_CAPTURE, JSON.stringify({ kind: 'claude-provider', argv: args, env: environment() }) + String.fromCharCode(10));
const code = "const fs=require('node:fs');const keys=" + JSON.stringify(keys) + ";const env={};for(const key of keys)if(process.env[key]!==undefined)env[key]=process.env[key];fs.appendFileSync(process.env.FAKE_PROVIDER_CAPTURE,JSON.stringify({kind:'claude-tool',env})+String.fromCharCode(10))";
const result = spawnSync(process.execPath, ['-e', code], { env: { ...process.env, CLAUDE_CODE_SESSION_ID: sessionId } });
if (result.status !== 0) process.exit(result.status || 1);
`;

test('A fresh Claude worker receives the configured account without Codex or caller session markers', async () => {
  const temporary = temporaryDirectory();
  const capturePath = join(temporary.path, 'claude-provider.jsonl');
  const bin = join(temporary.path, 'bin');
  mkdirSync(bin, { recursive: true });
  const claude = join(bin, 'claude');
  writeFileSync(claude, fakeClaude);
  chmodSync(claude, 0o755);
  const claudeHome = join(temporary.path, 'accounts', 'claude');
  const codexHome = join(temporary.path, 'accounts', 'codex');
  mkdirSync(claudeHome, { recursive: true });
  const parent = hostileEnvironment(capturePath, codexHome, claudeHome);
  parent.PATH = `${bin}:${parent.PATH}`;
  const dbPath = join(temporary.path, 'state.sqlite');
  const db = openDb(dbPath);
  const spec: ManagerSpec = {
    id: 'claude-manager',
    goal: 'claude-manager',
    objective: 'Exercise a controlled Claude session',
    brief: 'Use the configured Claude account.',
    cwd: temporary.path,
    engine: 'claude',
    pool: { id: 'claude-test', codexHome: claudeHome, executable: 'claude' },
    budget: 800,
    effort: 'low',
    supermanager: 'root',
    limits: { turns: 100, turnsWithoutDecision: 100, wallMs: 60_000 },
  };
  try {
    await withEnvironment(parent, async () => {
      const retired = spawnSync(
        process.execPath,
        [
          join(import.meta.dir, 'fixtures/cli-runtime.ts'),
          'manager',
          'start',
          spec.id,
          '--engine',
          'claude',
          '--budget',
          String(spec.budget),
        ],
        {
          env: { ...parent, FAKE_GOAL_STATE: temporary.path, FAKE_GOAL_MAIN: temporary.path },
          encoding: 'utf8',
          timeout: 10_000,
        },
      );
      expect(retired.status).toBe(1);
      expect(retired.stderr).toContain('Managed manager launches and assignments are retired');
      expect(captured(capturePath)).toHaveLength(0);

      const pool: Pool = {
        name: spec.pool.id,
        cli: 'claude',
        classes: ['claude'],
        configDirectory: claudeHome,
        command: claude,
        allowanceKey: spec.pool.id,
        policy: { weight: 1, reservePercent: 0, allowUnknown: true, maxAgeMs: 60_000 },
      };
      const [command, argv] = launchCommand({
        pool,
        profile: { cli: 'claude', model: 'claude-opus-5-5', effort: 'low', poolClass: 'claude' },
        worktree: spec.cwd,
        prompt: spec.brief,
      });
      const result = spawnSync(command, argv, {
        cwd: spec.cwd,
        env: workerEnvironment(pool, {}, parent),
        encoding: 'utf8',
        timeout: 10_000,
      });
      expect(result.stderr).toBe('');
      expect(result.status).toBe(0);
      const fresh = captured(capturePath).find((value) => value.kind === 'claude-provider');
      expect(fresh?.argv).not.toContain('--resume');
      expect(fresh?.env).toMatchObject({ CLAUDE_CONFIG_DIR: claudeHome });
      expect(fresh?.env.GOAL_MANAGER).toBeUndefined();
      expect(fresh?.env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
      expect(fresh?.env.CLAUDE_CUSTOM_RUNTIME_HINT).toBeUndefined();
      expect(fresh?.env.CODEX_THREAD_ID).toBeUndefined();
      expect(fresh?.env.CODEX_SESSION_ID).toBeUndefined();
      const tool = captured(capturePath).find((value) => value.kind === 'claude-tool')?.env as NodeJS.ProcessEnv;
      expect(tool.CLAUDE_CODE_SESSION_ID).toMatch(/^[a-f0-9-]{36}$/);
      expect(tool.CLAUDE_CONFIG_DIR).toBe(claudeHome);
      expect(tool.CODEX_THREAD_ID).toBeUndefined();
      expect(authenticatedManager(db, tool)).toBeUndefined();
    });
  } finally {
    db.close();
    temporary.close();
  }
});
