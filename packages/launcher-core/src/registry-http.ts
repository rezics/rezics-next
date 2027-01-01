import { createKernelClient } from '@rezics/client';

export class UsageError extends Error {}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
function requireValue(value: string | undefined, pattern?: RegExp): string {
  if (!value || (pattern && !pattern.test(value)))
    throw new UsageError('Check the API origin, bearer and command key.');
  return value;
}

export function api(authenticated = true) {
  const origin = new URL(requireValue(process.env.REZICS_API_ORIGIN));
  if (
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    !(
      origin.protocol === 'https:' ||
      (origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
    )
  )
    throw new UsageError('Choose an HTTPS API origin or a local loopback server.');
  return createKernelClient(
    origin.origin,
    authenticated ? { headers: { authorization: 'Bearer ' + requireValue(process.env.REZICS_TOKEN) } } : {},
  ).launcher;
}

export function transport() {
  return { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30_000) } as const;
}

export function writeOptions() {
  const key = requireValue(process.env.REZICS_COMMAND_KEY, uuid);
  return { fetch: transport(), headers: { 'idempotency-key': JSON.stringify(key) } };
}

export async function response(result: PromiseLike<{ status: number; data: unknown }>) {
  const { status, data } = await result;
  if (status !== 200 && status !== 201)
    throw new UsageError(`Launcher request failed (HTTP ${status}). Keep the same command key for an uncertain retry.`);
  return data;
}
