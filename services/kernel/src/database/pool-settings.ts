import { ConfigError } from '../database/config-error.ts';

export const KERNEL_POOL_MAX = 10;
const DEFAULT_ACQUIRE_TIMEOUT_MILLIS = 200;
const ACQUIRE_TIMEOUT_VARIABLE = 'KERNEL_POOL_ACQUIRE_TIMEOUT_MS';

export function readPoolAcquireTimeoutMillis(env: NodeJS.ProcessEnv = process.env): number {
  const value = env[ACQUIRE_TIMEOUT_VARIABLE];
  if (value === undefined) return DEFAULT_ACQUIRE_TIMEOUT_MILLIS;
  if (!/^\d+$/.test(value)) throw new ConfigError(ACQUIRE_TIMEOUT_VARIABLE);
  const timeout = Number(value);
  if (!Number.isInteger(timeout) || timeout < 50 || timeout > 10_000) {
    throw new ConfigError(ACQUIRE_TIMEOUT_VARIABLE);
  }
  return timeout;
}

export type HttpPoolPolicy = 'shared' | 'separate';

export function readHttpPoolPolicy(
  value: string | undefined,
  connections: number,
  listeners = 1,
): HttpPoolPolicy {
  if (value === undefined || value === 'shared') return 'shared';
  if (value !== 'separate') throw new ConfigError('KERNEL_HTTP_POOL_POLICY');
  if (connections < 4 * listeners)
    throw new ConfigError('KERNEL_HTTP_POOL_SIZE must cover four sessions per listener in separate mode');
  return value;
}
