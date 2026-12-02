import { expect, test } from 'bun:test';
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { KERNEL_CHECK_NONCE_LABEL, startPostgresContainer } from '../../../services/kernel/scripts/check.ts';
import {
  createOwnedPostgresSocketDirectory,
  isolatedOwnedPostgresUrl,
  isolatedReyloPostgresUrl,
  listenOwnedPostgresSocketProxy,
  nativeOwnedPostgresIsolated,
  networkInterfaceNames,
  OwnedPostgresAttempts,
  ownedPostgresIsolated,
} from './native/owned-postgres.ts';

test('both native PostgreSQL attempts are retained before Docker can create a volume', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'native-pg-attempts-test-'));
  const seen: string[] = [];
  try {
    const container = startPostgresContainer(
      (args) => {
        if (args[0] === 'volume' && args[1] === 'create') {
          const prefix = `${KERNEL_CHECK_NONCE_LABEL}=`;
          const nonce = args.find((arg) => arg.startsWith(prefix))!.slice(prefix.length);
          expect(readdirSync(directory)).toContain(nonce);
          seen.push(nonce);
          return args.at(-1)!;
        }
        if (args[0] === 'run') {
          if (seen.length === 1) throw Object.assign(new Error('simulated Docker timeout'), { code: 'ETIMEDOUT' });
          return 'owned-container';
        }
        // The timed-out attempt's mocked Docker listings confirm absence before the retry.
        return '';
      },
      { attemptNonces: new OwnedPostgresAttempts(directory) },
    );
    expect(container).toBe('owned-container');
    expect(new Set(seen).size).toBe(2);
    expect((await readdir(directory)).sort()).toEqual(seen.toSorted());
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('a loopback-only netns is isolated from published PostgreSQL host ports', () => {
  expect(
    nativeOwnedPostgresIsolated({
      pid: 4321,
      interfaceNames: ['lo'],
      ownNamespace: 'net:[1]',
      pid1Namespace: 'net:[1]',
    }),
  ).toBe(true);
});

test('an unreadable PID 1 netns is isolation even when other interfaces exist', () => {
  expect(
    nativeOwnedPostgresIsolated({
      pid: 99,
      interfaceNames: ['lo', 'eth0'],
      ownNamespace: 'net:[2]',
    }),
  ).toBe(true);
});

test('the shared host netns keeps the published PostgreSQL port', () => {
  expect(
    nativeOwnedPostgresIsolated({
      pid: 7,
      interfaceNames: ['lo', 'eth0'],
      ownNamespace: 'net:[3]',
      pid1Namespace: 'net:[3]',
    }),
  ).toBe(false);
});

test('an isolated socket URL uses the host directory instead of a TCP port', () => {
  expect(isolatedOwnedPostgresUrl('/tmp/native-owned-pg-socket')).toBe(
    'postgres://rezics:rezics@localhost/rezics?host=/tmp/native-owned-pg-socket&sslmode=disable',
  );
});

test('an isolated PostgreSQL socket remains reachable from a deep temporary root', async () => {
  const root = await mkdtemp(join(tmpdir(), 'native-pg-test-'));
  try {
    const deep = join(root, 'nested'.repeat(24));
    await mkdir(deep);
    const directory = await createOwnedPostgresSocketDirectory(deep);
    const listener = createServer();
    try {
      const socketPath = join(directory, '.s.PGSQL.5432');
      await new Promise<void>((resolve, reject) => {
        listener.once('error', reject);
        listener.listen(socketPath, resolve);
      });
      expect((await lstat(socketPath)).isSocket()).toBe(true);
    } finally {
      if (listener.listening) await new Promise<void>((resolve) => listener.close(() => resolve()));
      await rm(directory, { recursive: true, force: true });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Reylo analysis on an isolated socket uses loopback TCP instead of libpq host', () => {
  expect(isolatedReyloPostgresUrl(54329, 'native_web_analysis_abc')).toBe(
    'postgres://rezics:rezics@127.0.0.1:54329/native_web_analysis_abc?sslmode=disable',
  );
  expect(() => isolatedReyloPostgresUrl(0, 'native_web_analysis_abc')).toThrow('TCP port');
  expect(() => isolatedReyloPostgresUrl(54329, 'native-web;drop')).toThrow('Unsafe analysis database name');
});

test('Reylo-style sync analysis reaches postgres while the stack host is blocked', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'native-pg-proxy-sync-'));
  const socketPath = join(directory, '.s.PGSQL.5432');
  const fake = spawn(
    process.execPath,
    [
      '-e',
      `import { createServer } from 'node:net';
const listener = createServer((socket) => {
  socket.on('data', (chunk) => socket.write(chunk));
});
listener.listen(${JSON.stringify(socketPath)}, () => process.stdout.write('ready\\n'));`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = (error: Error) => reject(error);
      fake.once('error', fail);
      fake.once('exit', (code, signal) => fail(new Error(`Fake PostgreSQL exited ${code ?? signal}`)));
      fake.stdout?.once('data', (chunk: Buffer) => {
        if (chunk.toString().includes('ready')) resolve();
        else fail(new Error(`Fake PostgreSQL started with ${chunk}`));
      });
    });
    const proxy = await listenOwnedPostgresSocketProxy(directory);
    try {
      const result = spawnSync(
        process.execPath,
        [
          '-e',
          `import { connect } from 'node:net';
const socket = connect({ port: ${proxy.port}, host: '127.0.0.1' });
const reply = await new Promise((resolve, reject) => {
  socket.once('error', reject);
  socket.once('data', (chunk) => resolve(chunk.toString()));
  socket.write('from-tcp');
});
await new Promise((resolve) => socket.end(resolve));
process.stdout.write(reply);`,
        ],
        { encoding: 'utf8', timeout: 8_000 },
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toBe('from-tcp');
    } finally {
      await proxy.close();
    }
  } finally {
    fake.kill('SIGTERM');
    await rm(directory, { recursive: true, force: true });
  }
});

test('a loopback proxy reaches a unix-socket PostgreSQL listener', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'native-pg-proxy-'));
  const received: Buffer[] = [];
  const listener = createServer((socket) => {
    socket.on('data', (chunk) => received.push(chunk));
    socket.write('from-socket');
  });
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(join(directory, '.s.PGSQL.5432'), () => {
      listener.off('error', reject);
      resolve();
    });
  });
  try {
    const proxy = await listenOwnedPostgresSocketProxy(directory);
    try {
      const client = connect({ port: proxy.port, host: '127.0.0.1' });
      const reply = await new Promise<string>((resolve, reject) => {
        client.once('error', reject);
        client.once('data', (chunk) => resolve(chunk.toString()));
        client.write('from-tcp');
      });
      expect(reply).toBe('from-socket');
      expect(Buffer.concat(received).toString()).toBe('from-tcp');
      client.end();
    } finally {
      await proxy.close();
    }
  } finally {
    await new Promise<void>((resolve) => listener.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
});

test('/proc/net/dev interface names include loopback', () => {
  expect(networkInterfaceNames()).toContain('lo');
});

test('a private-network process is isolated from published PostgreSQL host ports', () => {
  const names = networkInterfaceNames();
  if (names.length > 0 && names.every((name) => name === 'lo')) expect(ownedPostgresIsolated()).toBe(true);
});
