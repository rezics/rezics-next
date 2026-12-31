import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, linkSync, lstatSync, unlinkSync } from 'node:fs';
import { createConnection, createServer, type Socket } from 'node:net';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { AgentError, rezicsAgent, type AgentDecision, type RezicsAgentOptions } from '@rezics/client/agent';
import { privateParent } from './reader-store.ts';
import { terminalText } from './stdio.ts';

type Lifetime = 'session' | 'call';
type Endpoint = { path: string; session: string; current: () => boolean };
type Question = (text: string, signal: AbortSignal) => Promise<boolean>;
const maxBytes = 64 * 1024;
const duration = 90_000;
const unavailable = () =>
  new AgentError('Start review with the same personal session and a new private Unix socket in a 0700 directory.');
const digest = (text: string) => createHash('sha256').update(text).digest('hex');

function identity(path: string, socket: boolean) {
  const uid = privateParent(path);
  const file = lstatSync(path, { bigint: true });
  if (
    file.uid !== BigInt(uid) ||
    file.nlink !== 1n ||
    (file.mode & 0o777n) !== 0o600n ||
    !(socket ? file.isSocket() : file.isFile())
  )
    throw unavailable();
  // The SQLite file stays in place across a normal rotation. Pin the socket more strictly.
  return file.dev + '/' + file.ino + (socket ? '/' + file.ctimeNs : '');
}

export function reviewEndpoint(path: string, sessionPath: string, receiver: boolean): Endpoint {
  try {
    privateParent(path);
    if (Buffer.byteLength(path) > 100 || path.includes('\0') || /-(journal|wal|shm)$/.test(path)) throw unavailable();
    if (receiver && lstatSync(path, { throwIfNoEntry: false })) throw unavailable();
    const session = identity(sessionPath, false);
    const socket = receiver ? undefined : identity(path, true);
    return {
      path,
      session,
      current() {
        try {
          return identity(sessionPath, false) === session && (receiver || identity(path, true) === socket);
        } catch {
          return false;
        }
      },
    };
  } catch {
    throw unavailable();
  }
}

function scope(options: RezicsAgentOptions, endpoint: Endpoint) {
  const { personalSession, topics, access, allowDiscard, webOrigin, host } = options;
  if (!personalSession || !topics?.length || host?.authorize || !endpoint.current()) throw unavailable();
  const { accountId, clientId, sessionId, origin, scopes } = personalSession;
  const ceiling = { access, topics, allowDiscard, webOrigin, restrictedByPolicy: !!host?.policy };
  const owner = { accountId, clientId, sessionId, origin, scopes, ...ceiling };
  const binding = digest(JSON.stringify(['rezics.live-review/1', endpoint.session, owner, host?.policy]));
  const current = () => {
    return (
      endpoint.current() &&
      (!host?.isCurrent || host.isCurrent()) &&
      (!host?.policy || Date.now() < host.policy.expiresAt) &&
      personalSession.isActive() &&
      personalSession.expiresAt > Date.now()
    );
  };
  return { owner, binding, current, personalSession };
}

// One connection per decision. A response acknowledges exactly one frame, including its fresh nonce.
type Proposal = { frame: string; expires: number; binding: string; current: () => boolean };
function request(endpoint: Endpoint, { frame, expires, binding, current }: Proposal, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted) return resolve(false);
    const socket = createConnection(endpoint.path);
    let sent = false;
    let expected = binding + '\n';
    let reply = '';
    const timer = setTimeout(() => finish(false), Math.max(0, expires - Date.now()));
    const cancel = () => finish(false);
    function finish(approved: boolean) {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      resolve(approved);
      socket.destroy();
    }
    signal.addEventListener('abort', cancel, { once: true });
    socket.once('error', cancel);
    socket.once('close', () => finish(false));
    socket.on('data', (chunk: Buffer) => {
      reply += chunk.toString('latin1');
      if (!expected.startsWith(reply)) return finish(false);
      if (!sent && reply === expected) {
        // A different account or policy at a valid private path must never receive the arguments.
        if (signal.aborted || !current() || Date.now() >= expires) return finish(false);
        sent = true;
        expected = digest(frame) + '\n';
        reply = '';
        socket.write(frame);
      }
    });
    socket.once('end', () => finish(sent && reply === expected && Date.now() < expires));
  });
}

export function reviewRequests(options: RezicsAgentOptions, endpoint: Endpoint, dispatcherLifetime: Lifetime) {
  const { host } = options;
  const { binding, current, personalSession } = scope(options, endpoint);
  const catalogue = rezicsAgent({ ...options, dispatcherLifetime, host: { ...host, authorize: () => false } });
  return (decision: AgentDecision) => {
    const spec = catalogue.tools.find((item) => item.name === decision.tool);
    if (!spec || !current() || !shallow(decision)) return;
    const expires = Math.min(Date.now() + duration, personalSession.expiresAt, host?.policy?.expiresAt ?? Infinity);
    const packet = {
      binding,
      dispatcherLifetime,
      nonce: randomUUID(),
      expires,
      contract: digest(JSON.stringify(spec)),
      decision,
    };
    const frame = JSON.stringify(packet) + '\n';
    if (Buffer.byteLength(frame) > maxBytes || !isDeepStrictEqual(JSON.parse(frame), packet)) return;
    return { frame, expires, binding, current };
  };
}

export function reviewClient(
  options: RezicsAgentOptions,
  endpoint: Endpoint,
  dispatcherLifetime: Lifetime,
  currentSignal?: () => AbortSignal,
) {
  const { host } = options;
  const prepare = reviewRequests(options, endpoint, dispatcherLifetime);
  const single = new AbortController();
  const signal = currentSignal ?? (() => single.signal);
  return {
    ...options,
    dispatcherLifetime,
    host: {
      ...host,
      isCurrent: () => !signal().aborted && endpoint.current() && (!host?.isCurrent || host.isCurrent()),
      async authorize(decision: AgentDecision) {
        try {
          const proposal = prepare(decision);
          if (!proposal) return false;
          const live = signal();
          const approved = await request(endpoint, proposal, live);
          return approved && !live.aborted && proposal.current() && Date.now() < proposal.expires;
        } catch {
          return false;
        }
      },
    },
  };
}

function shallow(value: unknown, depth = 24): boolean {
  return !value || typeof value !== 'object' || (depth > 0 && Object.values(value).every((v) => shallow(v, depth - 1)));
}

// Reconstruct the installed tool and run the dispatcher's policy and schema checks.
// The terminal always refuses dispatch. It has no signer or authority to run a tool.
export async function reviewQuestion(options: RezicsAgentOptions, endpoint: Endpoint, frame: string) {
  if (Buffer.byteLength(frame) > maxBytes) return;
  const value = JSON.parse(frame);
  if (!value || !shallow(value)) return;
  const { binding, dispatcherLifetime, nonce, expires, contract, decision } = value;
  if (JSON.stringify({ binding, dispatcherLifetime, nonce, expires, contract, decision }) + '\n' !== frame) return;
  const check = scope(options, endpoint);
  if (
    binding !== check.binding ||
    !check.current() ||
    (dispatcherLifetime !== 'call' && dispatcherLifetime !== 'session') ||
    typeof nonce !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(nonce) ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now() ||
    expires > Date.now() + duration ||
    typeof decision?.tool !== 'string' ||
    decision.tool === 'rezics_capabilities' ||
    decision.tool === 'rezics_guide'
  )
    return;
  const decisions: AgentDecision[] = [];
  const preview = rezicsAgent({
    ...options,
    dispatcherLifetime,
    host: {
      ...options.host,
      authorize(input) {
        decisions.push(input);
        return false;
      },
    },
  });
  const spec = preview.tools.find((item) => item.name === decision.tool);
  if (!spec || digest(JSON.stringify(spec)) !== contract) return;
  await preview.call(spec.name, decision.input).catch(() => {});
  const [observed] = decisions;
  if (!observed || !isDeepStrictEqual(observed, decision)) return;
  const text = terminalText({
    ...check.owner,
    transport: dispatcherLifetime === 'session' ? 'MCP' : 'CLI',
    deadline: new Date(expires).toISOString(),
    tool: spec.name,
    description: spec.description,
    effect: spec.annotations.readOnlyHint ? 'read' : 'change',
    destructive: spec.annotations.destructiveHint === true,
    requiredAccess: observed.access,
    operations: observed.operations,
    arguments: observed.input,
  });
  if (Buffer.byteLength(text) > 2 * maxBytes) return;
  return { text, expires, current: () => check.current() && Date.now() < expires };
}

async function receive(socket: Socket, signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const buffer = Buffer.alloc(maxBytes);
    let used = 0;
    let done = false;
    signal.addEventListener('abort', () => reject(unavailable()), { once: true });
    socket.on('data', (bytes: Buffer) => {
      if (done || used + bytes.length > maxBytes) return socket.destroy();
      used += bytes.copy(buffer, used);
      const newline = bytes.indexOf(10);
      if (newline === -1) return;
      if (newline !== bytes.length - 1) return socket.destroy();
      done = true;
      try {
        resolve(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, used)));
      } catch {
        reject(unavailable());
      }
    });
  });
}

export async function listenForReviews(
  options: RezicsAgentOptions,
  endpoint: Endpoint,
  ask: Question,
  signal: AbortSignal,
) {
  const { path } = endpoint;
  const check = scope(options, endpoint);
  if (!check.current() || signal.aborted) throw unavailable();
  // Bind a random name, then link once. Neither startup nor net.Server.close can replace
  // or remove another process's listener at the configured name.
  const scratch = join(dirname(path), '.rz-' + randomUUID().slice(0, 12));
  if (Buffer.byteLength(scratch) > 100) throw unavailable();
  let listener: string | undefined;
  const active: { socket?: Socket } = {};
  const present = () => listener && identity(path, true) === listener && !signal.aborted;
  async function review(socket: Socket) {
    const cancelled = new AbortController();
    const abort = () => cancelled.abort();
    socket.once('close', abort);
    socket.once('end', abort);
    const stop = AbortSignal.any([signal, cancelled.signal]);
    let timer = setTimeout(abort, 5000);
    try {
      if (!present() || !check.current()) return;
      socket.write(check.binding + '\n');
      const frame = await receive(socket, stop);
      const question = await reviewQuestion(options, endpoint, frame);
      if (!question || stop.aborted || !present() || !question.current()) return;
      clearTimeout(timer);
      timer = setTimeout(abort, Math.max(0, question.expires - Date.now()));
      if ((await ask(question.text, stop)) && !stop.aborted && present() && question.current()) {
        socket.setTimeout(2000, () => socket.destroy());
        socket.end(digest(frame) + '\n');
      }
    } finally {
      clearTimeout(timer);
      delete active.socket;
      if (!socket.writableEnded) socket.destroy();
    }
  }
  const server = createServer((socket) => {
    socket.once('error', () => socket.destroy());
    if (active.socket || !listener || signal.aborted) return socket.destroy();
    active.socket = socket;
    void review(socket).catch(() => socket.destroy());
  });
  server.maxConnections = 4;
  let failed = false;
  const finished = new Promise<void>((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true });
    server.on('error', () => {
      failed = true;
      resolve();
    });
  });
  try {
    await Promise.race([new Promise<void>((resolve) => server.listen(scratch, resolve)), finished]);
    if (signal.aborted || failed) throw unavailable();
    chmodSync(scratch, 0o600);
    linkSync(scratch, path);
    unlinkSync(scratch);
    listener = identity(path, true);
    if (!check.current()) throw unavailable();
    console.log('Ready for live REZICS review. Press Ctrl+C to stop.');
    await finished;
    if (failed) throw unavailable();
  } catch {
    throw unavailable();
  } finally {
    active.socket?.destroy();
    server.close();
    try {
      if (listener && identity(path, true) === listener) unlinkSync(path);
    } catch {
      // Never remove a replacement or print a private path.
    }
  }
}
