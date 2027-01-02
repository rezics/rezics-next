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
  occupiedBy?: readonly string[];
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
      const dispatch: number[] = [];
      let timedOut = 0;
      let unissued = 0;
      let unfinished = 0;
      let failed = 0;
      let late = 0;
      for (const row of group) {
        if (row.dispatchedMs !== null) dispatch.push(row.dispatchedMs - row.dueMs);
        if (row.error === 'timeout' || row.error === 'HTTP 503 deadline_exceeded' ||
            row.error === 'HTTP 408' || row.error === 'HTTP 504') timedOut++;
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
      dispatch.sort((a, b) => a - b);
      correct.sort((a, b) => a - b);
      elapsed.sort((a, b) => a - b);
      return [
        name,
        {
          offered: group.length,
          dispatched: dispatch.length,
          completed: dispatch.length - unfinished,
          timedOut,
          dispatchDelayMs: percentiles(dispatch, dispatch.length),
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

/** Client actions can include several requests. Never charge their elapsed time as server permit time. */
export function clientOccupancy(rows: readonly Observation[], windowMs: number) {
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new RangeError('Invalid offer window');
  const lanes = new Map<string, { slotMs: number; tailMs: number; atFull: number }>();
  function lane(name: string) {
    const current = lanes.get(name);
    if (current) return current;
    const next = { slotMs: 0, tailMs: 0, atFull: 0 };
    lanes.set(name, next);
    return next;
  }
  let full = 0;
  let unfinished = 0;
  let slotMs = 0;
  let tailMs = 0;
  for (const row of rows) {
    const group = lane(row.name);
    if (row.occupiedBy) {
      full++;
      for (const name of row.occupiedBy) lane(name).atFull++;
    }
    if (row.dispatchedMs === null) continue;
    // An unresolved action supplies a lower bound through the end of the offer.
    if (row.completedMs === null) unfinished++;
    const end = row.completedMs ?? windowMs;
    const inside = Math.max(0, Math.min(windowMs, end) - row.dispatchedMs);
    const tail = Math.max(0, end - Math.max(windowMs, row.dispatchedMs));
    group.slotMs += inside;
    group.tailMs += tail;
    slotMs += inside;
    tailMs += tail;
  }
  return {
    windowMs,
    meanActive: slotMs / windowMs,
    slotMs,
    tailMs,
    full,
    unfinished,
    lanes: Object.fromEntries(lanes),
  };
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
  const pending = new Map<Promise<void>, string>();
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
      if (full) row.occupiedBy = [...pending.values()];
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
    pending.set(result, name);
  }
  await Promise.all(pending.keys());
  return rows;
}
