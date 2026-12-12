import type { KernelClient } from './index.ts';
import { isLauncherPreferences, type LauncherPreferences } from './kernel/access/launcher-preferences.ts';

export type LauncherPreferenceSnapshot = {
  version: number;
  launcher: LauncherPreferences;
  writable: boolean;
};

/** Reports only a status. The other private account preferences never enter Launcher diagnostics. */
export class LauncherPreferenceError extends Error {
  constructor(readonly status: number) {
    super(`Launcher preferences request failed (${status}).`);
    this.name = 'LauncherPreferenceError';
  }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function endpoint(client: KernelClient, accountId: string) {
  if (typeof accountId !== 'string' || !uuid.test(accountId)) throw new LauncherPreferenceError(400);
  return client.accounts({ accountId }).preferences;
}

function transport(signal?: AbortSignal): RequestInit {
  return { cache: 'no-store', redirect: 'error', signal: signal ?? AbortSignal.timeout(15_000) };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function snapshot(result: { status: number; data: unknown }): LauncherPreferenceSnapshot {
  if (result.status !== 200) throw new LauncherPreferenceError(result.status);
  const data = result.data;
  if (
    !record(data) ||
    !isLauncherPreferences(data.launcher) ||
    typeof data.version !== 'number' ||
    !Number.isSafeInteger(data.version) ||
    data.version < 0 ||
    data.version > 2147483647 ||
    !record(data.allowedActions) ||
    !record(data.allowedActions.update) ||
    typeof data.allowedActions.update.allowed !== 'boolean'
  )
    throw new LauncherPreferenceError(502);
  return { version: data.version, launcher: data.launcher, writable: data.allowedActions.update.allowed };
}

/** Read the caller's portable settings. A missing or malformed section cannot authorize a reset. */
export async function readLauncherPreferences(
  client: KernelClient,
  accountId: string,
  signal?: AbortSignal,
): Promise<LauncherPreferenceSnapshot> {
  return snapshot(await endpoint(client, accountId).get({ fetch: transport(signal) }));
}

/** Replace only the reviewed Launcher section. Reuse this key and body after an unknown delivery outcome. */
export async function writeLauncherPreferences(
  client: KernelClient,
  accountId: string,
  input: { expectedVersion: number; launcher: LauncherPreferences | null; key: string },
  signal?: AbortSignal,
): Promise<LauncherPreferenceSnapshot> {
  const { expectedVersion, key } = input;
  const launcher = structuredClone(input.launcher);
  if (
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 0 ||
    expectedVersion > 2147483646 ||
    typeof key !== 'string' ||
    !uuid.test(key) ||
    (launcher !== null && !isLauncherPreferences(launcher))
  )
    throw new LauncherPreferenceError(400);
  const body = { expectedVersion, launcher };
  return snapshot(
    await endpoint(client, accountId).patch(body, {
      headers: { 'idempotency-key': JSON.stringify(key) },
      fetch: transport(signal),
    }),
  );
}
