import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { AgentError, type AgentActivity, type AgentHost, type AgentPolicy } from '@rezics/client/agent';
import { openAgentActivityStore } from './reader-store.ts';

const maximum = 8 * 1024 * 1024;
const unavailable = () => new AgentError('Choose a current private approval file for this account and connection.');

/** The trusted host picks a private file. Replacing or modifying it ends this
 * session's approval. Opening a new one requires a new dispatcher. */
export function privateRecord(path: string, limit = maximum) {
  let fd: number | undefined;
  try {
    if (!isAbsolute(path)) throw unavailable();
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const file = fstatSync(fd, { bigint: true });
    if (
      !file.isFile() ||
      file.nlink !== 1n ||
      file.size < 1n ||
      file.size > limit ||
      (process.geteuid && (file.uid !== BigInt(process.geteuid()) || (file.mode & 0o077n) !== 0n))
    )
      throw unavailable();
    const data = Buffer.alloc(Number(file.size));
    if (readSync(fd, data) !== data.length) throw unavailable();
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw unavailable();
    const isCurrent = () => {
      try {
        const next = lstatSync(path, { bigint: true });
        return (
          next.isFile() &&
          next.dev === file.dev &&
          next.ino === file.ino &&
          next.size === file.size &&
          next.ctimeNs === file.ctimeNs &&
          next.mtimeNs === file.mtimeNs
        );
      } catch {
        return false;
      }
    };
    if (!isCurrent()) throw unavailable();
    return { value, isCurrent };
  } catch {
    throw unavailable();
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function loadPolicy(path: string) {
  const { value, isCurrent } = privateRecord(path);
  const policy = value as AgentPolicy;
  if (!Array.isArray(policy.rules)) throw unavailable();
  return { policy, isCurrent };
}

type Activity = { format: 'agent-activity/1'; events: AgentActivity[] };
const phases = ['denied', 'started', 'returned', 'failed', 'withheld'];
const levels = ['local', 'read', 'private', 'draft', 'publish', 'discard'];
const activityError = () => new AgentError('Use a separate private activity file for this host.');

function recent(value: unknown): AgentActivity[] {
  if (value === null) return [];
  const log = value as Activity;
  if (log.format !== 'agent-activity/1' || !Array.isArray(log.events) || log.events.length > 48) throw activityError();
  return log.events.map(({ time, callId, phase, tool, access }) => {
    if (
      !Number.isSafeInteger(time) ||
      typeof callId !== 'string' ||
      !/^[0-9a-f-]{36}$/.test(callId) ||
      typeof tool !== 'string' ||
      !/^[a-z][a-z0-9_]{0,127}$/.test(tool) ||
      !levels.includes(access) ||
      !phases.includes(phase)
    )
      throw activityError();
    return { time, callId, phase, tool, access };
  });
}

/** Reuse owner-only SQLite and compare-and-swap. The log records attempts,
 * not their payloads or permission to replay an action. */
export function localAgentHost(policyPath?: string, activityPath?: string): AgentHost | undefined {
  if (policyPath === undefined && activityPath === undefined) return;
  const host: AgentHost = policyPath === undefined ? {} : loadPolicy(policyPath);
  if (activityPath === undefined) return host;
  const store = openAgentActivityStore(activityPath);
  process.once('exit', () => store.close());
  recent(store.load().value);
  host.observe = (event) => {
    try {
      for (let i = 0; i < 4; ++i) {
        const row = store.load();
        const events = [...recent(row.value).slice(-47), event];
        if (store.save(row.version, { format: 'agent-activity/1', events } satisfies Activity)) return;
      }
      throw activityError();
    } catch {
      if (event.phase === 'started') throw activityError();
      console.error('The activity log is incomplete. Check the private store and the original result before retrying.');
    }
  };
  return host;
}

export function recentActivity(path: string) {
  const store = openAgentActivityStore(path);
  try {
    return recent(store.load().value);
  } finally {
    store.close();
  }
}
