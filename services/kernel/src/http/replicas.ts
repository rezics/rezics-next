import { ConfigError } from '../commerce/config.ts';
import { ADMISSION_LIMITS } from './admission.ts';

export function httpReplicaCapacity(
  count: number,
  index: number,
  total: { pool: number; permits: number; health: number; normalQueue?: number },
) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > ADMISSION_LIMITS.bearer ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= count
  )
    throw new ConfigError('KERNEL_HTTP_PROCESSES');
  if (count > total.health) throw new ConfigError('KERNEL_HTTP_HEALTH_POOL_SIZE');
  if (count > total.pool) throw new ConfigError('KERNEL_HTTP_POOL_SIZE');
  if (count > total.permits) throw new ConfigError('KERNEL_HTTP_PERMITS');
  const share = (n: number) => Math.floor(n / count) + Number(index < n % count);
  return {
    pool: share(total.pool),
    admission: {
      permits: share(total.permits),
      reserved: share(total.health),
      bearer: share(ADMISSION_LIMITS.bearer),
      queue: share(ADMISSION_LIMITS.queue),
      ...(total.normalQueue === undefined ? {} : { normalQueue: share(total.normalQueue) }),
    },
  };
}

/** All listeners share the same socket address. Losing a replica restarts the group through the service manager. */
export async function superviseHttpReplicas(count: number, entry: string) {
  const replicas: Bun.Subprocess[] = [];
  let stopping = false;
  let failed = false;
  let ready = 0;
  function stop() {
    stopping = true;
    for (const replica of replicas) if (replica.exitCode === null) replica.kill('SIGTERM');
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    for (let index = 0; index < count; index++) {
      let reported = false;
      const child = Bun.spawn([process.execPath, entry, '--http-replica', String(index)], {
        stdin: 'ignore',
        stdout: 'inherit',
        stderr: 'inherit',
        ipc(message) {
          if (!reported && message === 'ready') {
            reported = true;
            if (++ready === count && !stopping) console.info(`All ${count} kernel HTTP processes ready`);
          }
        },
        onExit() {
          if (!stopping) {
            failed = true;
            stop();
          }
        },
      });
      replicas.push(child);
    }
    await Promise.all(replicas.map((child) => child.exited));
  } finally {
    stop();
    await Promise.allSettled(replicas.map((child) => child.exited));
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
  if (failed) throw new Error('Kernel HTTP process exited unexpectedly');
}
