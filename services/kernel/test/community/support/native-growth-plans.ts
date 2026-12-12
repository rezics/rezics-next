import { appendFileSync, mkdirSync } from 'node:fs';
import type { PoolClient } from 'pg';
import type { GrowthDatabase } from '../../support/growth.ts';

type NativeGrowthContext = {
  check: string;
  scale: number;
  repetition: number;
  phase: 'warmup' | 'measured';
};

export function observeNativeGrowthPlans(database: GrowthDatabase): {
  run<T>(context: NativeGrowthContext, operation: () => Promise<T>): Promise<T>;
  flush(): void;
} {
  if (process.env.CONTENT_GROWTH_NATIVE_PLANS !== '1')
    return {
      run<T>(_context: NativeGrowthContext, operation: () => Promise<T>): Promise<T> {
        return operation();
      },
      flush() {
        return undefined;
      },
    };

  const file = '.temp/content-growth-native-plans.jsonl';
  const plans: Array<
    NativeGrowthContext & {
      statement: string | null;
      nativePlanJson: string;
      nativeNotice: string;
    }
  > = [];
  const attached = new WeakSet<PoolClient>();
  let context: NativeGrowthContext | undefined;
  let flushed = false;

  const onAcquire = (client: PoolClient): void => {
    if (attached.has(client)) return;
    attached.add(client);
    client.on('notice', (notice) => {
      const current = context;
      const message = notice.message;
      const marker = 'plan:\n';
      if (!current || typeof message !== 'string' || !message.startsWith('duration:') || !message.includes(marker))
        return;
      const nativePlanJson = message.slice(message.indexOf(marker) + marker.length);
      let statement: string | null = null;
      try {
        const parsed = JSON.parse(nativePlanJson) as unknown;
        const entries = Array.isArray(parsed) ? parsed : [parsed];
        const query = entries.find(
          (entry): entry is Record<string, unknown> =>
            typeof entry === 'object' &&
            entry !== null &&
            !Array.isArray(entry) &&
            typeof entry['Query Text'] === 'string',
        );
        if (query) statement = query['Query Text'] as string;
      } catch {
        // Retain the original notice even if PostgreSQL emits an unexpected plan document.
      }
      plans.push({
        ...current,
        statement,
        nativePlanJson,
        nativeNotice: message,
      });
    });
  };

  database.pool.on('acquire', onAcquire);
  return {
    async run<T>(next: NativeGrowthContext, operation: () => Promise<T>): Promise<T> {
      const previous = context;
      context = next;
      try {
        return await operation();
      } finally {
        context = previous;
      }
    },
    flush() {
      if (flushed) return;
      flushed = true;
      database.pool.removeListener('acquire', onAcquire);
      if (plans.length === 0) {
        process.stdout.write('CONTENT_GROWTH_NATIVE_PLANS captured 0 notices\n');
        return;
      }
      mkdirSync('.temp', { recursive: true });
      const jsonl = `${plans.map((plan) => JSON.stringify(plan)).join('\n')}\n`;
      appendFileSync(file, jsonl);
      process.stdout.write(`CONTENT_GROWTH_NATIVE_PLANS file=${file} records=${plans.length}\n`);
      process.stdout.write(`CONTENT_GROWTH_NATIVE_PLANS_BEGIN\n${jsonl}CONTENT_GROWTH_NATIVE_PLANS_END\n`);
    },
  };
}
