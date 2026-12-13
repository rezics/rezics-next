/** One original user action. The caller checks the returned state before resolving. */
export type Journey = {
  name: string;
  dueMs: number;
  budgetMs: number;
  run: () => Promise<void>;
};

export type Observation = {
  name: string;
  dueMs: number;
  budgetMs: number;
  dispatchedMs: number | null;
  completedMs: number | null;
  error?: string;
  unissued?: 'concurrency' | 'window' | 'both';
};

function percentiles(sorted: number[], trials: number) {
  const at = (p: number) => sorted[Math.ceil(p * trials) - 1] ?? null;
  return { p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

/** Missing and incorrect results stay at the end of the original denominator. */
export function scoreJourneys(rows: readonly Observation[]) {
  const groups = new Map<string, Observation[]>();
  for (const row of rows) {
    const group = groups.get(row.name) ?? [];
    group.push(row);
    groups.set(row.name, group);
  }
  return Object.fromEntries(
    [...groups].map(([name, group]) => {
      const correct: number[] = [];
      const elapsed: number[] = [];
      let unissued = 0;
      let unfinished = 0;
      let failed = 0;
      let late = 0;
      for (const row of group) {
        if (row.dispatchedMs === null) unissued++;
        else if (row.completedMs === null) unfinished++;
        else if (row.error !== undefined) failed++;
        else {
          const total = row.completedMs - row.dueMs;
          correct.push(total);
          elapsed.push(row.completedMs - row.dispatchedMs);
          if (total > row.budgetMs) late++;
        }
      }
      correct.sort((a, b) => a - b);
      elapsed.sort((a, b) => a - b);
      return [
        name,
        {
          offered: group.length,
          unissued,
          unfinished,
          failed,
          late,
          timely: correct.length - late,
          arrivalMs: percentiles(correct, group.length),
          correctServiceMs: percentiles(elapsed, elapsed.length),
        },
      ] as const;
    }),
  );
}

/** Dispatch independently of response time. Do not catch up with a burst after a blocked event loop. */
export async function replayJourneys(
  plan: readonly Journey[],
  dispatchWindowMs: number,
  concurrency: number,
  timer = { now: () => performance.now(), wait: (ms: number) => Bun.sleep(ms) },
): Promise<Observation[]> {
  const arrivals = plan.toSorted((a, b) => a.dueMs - b.dueMs);
  const started = timer.now();
  const now = () => timer.now() - started;
  const pending = new Set<Promise<void>>();
  const rows: Observation[] = [];
  for (const { name, dueMs, budgetMs, run } of arrivals) {
    const row: Observation = { name, dueMs, budgetMs, dispatchedMs: null, completedMs: null };
    rows.push(row);
    while (now() < dueMs) await timer.wait(Math.ceil(dueMs - now()));
    const issued = now();
    const full = pending.size >= concurrency;
    const missed = issued >= dueMs + dispatchWindowMs;
    if (full || missed) {
      row.unissued = full && missed ? 'both' : full ? 'concurrency' : 'window';
      continue;
    }
    row.dispatchedMs = issued;
    const result = (async () => {
      try {
        await run();
      } catch (cause) {
        row.error = cause instanceof Error ? cause.message.slice(0, 350) : 'Unknown error';
      } finally {
        row.completedMs = now();
      }
    })().finally(() => pending.delete(result));
    pending.add(result);
  }
  await Promise.all(pending);
  return rows;
}
