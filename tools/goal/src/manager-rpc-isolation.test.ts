import { expect, test } from 'bun:test';
import { createServer, type Server, type Socket } from 'node:net';
import { createInterface } from 'node:readline';
import { join, relative } from 'node:path';
import { hostRequest } from './integration-cli.ts';
import { temporaryDirectory } from './test-support.ts';

const short = (path: string) => relative(process.cwd(), path);
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function listen(path: string, onConnection: (socket: Socket) => void): Promise<Server> {
  const server = createServer(onConnection);
  const sockets = new Set<Socket>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  serverSockets.set(server, sockets);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(path, resolve);
  });
  return server;
}

const serverSockets = new WeakMap<Server, Set<Socket>>();

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
    for (const socket of serverSockets.get(server) ?? []) socket.destroy();
  });
}

test('manager host requests retry absent sockets only during setup and clean up timeout and early-close paths', async () => {
  const f = temporaryDirectory();
  const lateSocket = short(join(f.path, 'late.sock'));
  const timeoutSocket = short(join(f.path, 'timeout.sock'));
  const earlySocket = short(join(f.path, 'early.sock'));
  let lateRequests = 0;
  let timeoutRequests = 0;
  let timeoutClosed: (() => void) | undefined;
  const timeoutClientClosed = new Promise<void>((resolve) => (timeoutClosed = resolve));
  let unhandled: unknown[] = [];
  const onUnhandled = (error: unknown) => unhandled.push(error);
  process.on('unhandledRejection', onUnhandled);
  let lateServer: Server | undefined;
  let timeoutServer: Server | undefined;
  let earlyServer: Server | undefined;
  try {
    const lateResponse = hostRequest(lateSocket, { command: 'decision', manager: 'manager-a' }, 700, 10);
    await delay(60);
    lateServer = await listen(lateSocket, (socket) => {
      const lines = createInterface({ input: socket });
      lines.once('line', () => {
        lateRequests++;
        socket.end(`${JSON.stringify({ result: 'recovered' })}\n`);
      });
    });
    expect(await lateResponse).toBe('recovered');
    expect(lateRequests).toBe(1);
    await closeServer(lateServer);
    lateServer = undefined;

    timeoutServer = await listen(timeoutSocket, (socket) => {
      const lines = createInterface({ input: socket });
      lines.once('line', () => timeoutRequests++);
      socket.once('close', () => timeoutClosed?.());
    });
    let timeoutError: unknown;
    try {
      await hostRequest(timeoutSocket, { command: 'decision', manager: 'manager-a' }, 80, 10);
    } catch (error) {
      timeoutError = error;
    }
    expect((timeoutError as Error).message).toBe('Manager host request timed out after 80ms');
    await Promise.race([
      timeoutClientClosed,
      delay(500).then(() => {
        throw new Error('timed-out client stayed open');
      }),
    ]);
    expect(timeoutRequests).toBe(1);
    await closeServer(timeoutServer);
    timeoutServer = undefined;

    let earlyConnections = 0;
    earlyServer = await listen(earlySocket, (socket) => {
      earlyConnections++;
      socket.end();
    });
    let earlyError: unknown;
    try {
      await hostRequest(earlySocket, { command: 'decision', manager: 'manager-a' }, 300, 10);
    } catch (error) {
      earlyError = error;
    }
    expect((earlyError as Error).message).toMatch(/closed without a response|EPIPE|ECONNRESET/);
    expect(earlyConnections).toBe(1);
    await delay(50);
    expect(unhandled).toEqual([]);
  } finally {
    process.off('unhandledRejection', onUnhandled);
    if (lateServer) await closeServer(lateServer);
    if (timeoutServer) await closeServer(timeoutServer);
    if (earlyServer) await closeServer(earlyServer);
    f.close();
  }
}, 10_000);

test('a timed-out absent-socket request leaves no retry that can reach a later host', async () => {
  const f = temporaryDirectory();
  const path = short(join(f.path, 'future.sock'));
  let accepted = 0;
  let server: Server | undefined;
  try {
    let error: unknown;
    try {
      await hostRequest(path, { command: 'decision', manager: 'manager-a' }, 70, 25);
    } catch (caught) {
      error = caught;
    }
    expect((error as Error).message).toBe('Manager host request timed out after 70ms');
    server = await listen(path, () => accepted++);
    await delay(100);
    expect(accepted).toBe(0);
  } finally {
    if (server) await closeServer(server);
    f.close();
  }
}, 5_000);
