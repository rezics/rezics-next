import type { Pool } from 'pg';
import { registerPageObservation, type PageLag } from '../events/relay-health.ts';
import type { WorkService } from './contract/index.ts';

/** Run one bounded page at a time. The domain owns its claim, cursor and
 * recovery rules. Stopping never abandons a page or waits out an idle timer. */
export function startPageService(
  pool: Pool,
  options: { consumer: string; activeMs: number; idleMs: number; retryMs?: number; lag?: () => PageLag },
  step: () => Promise<boolean>,
): WorkService {
  const monitor = registerPageObservation(pool, options.consumer, options.lag);
  let stopped = false;
  let wake: (() => void) | undefined;
  async function run() {
    let failed = false;
    while (!stopped) {
      let delay: number;
      try {
        const active = await step();
        monitor?.observation.settle(Date.now(), active);
        failed = false;
        delay = active ? options.activeMs : options.idleMs;
      } catch {
        monitor?.observation.failure(Date.now());
        if (!failed) console.error(`Worker page failed for ${options.consumer}. Retrying from durable state.`);
        failed = true;
        delay = options.retryMs ?? options.idleMs;
      }
      if (stopped) return;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      wake = undefined;
    }
  }
  const running = run();
  return {
    async stop() {
      stopped = true;
      wake?.();
      await running;
      monitor?.retire();
    },
  };
}
