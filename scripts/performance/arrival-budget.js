// The issuer cycles through the ordered mix. A partial cycle retains its original slot order.
export function offeredByOperation(mix, arrivals) {
  const cycles = Math.floor(arrivals / mix.length);
  const remainder = arrivals % mix.length;
  const offered = {};
  for (const [index, name] of mix.entries()) {
    offered[name] = (offered[name] ?? 0) + cycles + Number(index < remainder);
  }
  return offered;
}

export function arrivalBudget(offered, withinBudget, budgetMs) {
  return {
    budgetMs,
    offered,
    withinBudget,
    missedBudget: offered - withinBudget,
    meetsP95: offered > 0 ? withinBudget >= Math.ceil((95 * offered) / 100) : null,
  };
}

// Spread each class over the whole block. Break equal deficits in declaration order.
export function productArrivals() {
  const weights = { forum: 35, wiki: 25, chapter: 15, search: 10, vote: 10, reply: 4, create: 1 };
  const lanes = Object.entries(weights).map(([name, weight]) => ({ name, weight, debt: 0, ordinal: 0 }));
  return Array.from({ length: 100 }, () => {
    for (const lane of lanes) lane.debt += lane.weight;
    const next = lanes.reduce((a, b) => (a.debt >= b.debt ? a : b));
    next.debt -= 100;
    return { name: next.name, ordinal: next.ordinal++ };
  });
}

// An iteration ordinal identifies the intended action, not the instant the worker was free.
// After an executor drop its original time slot cannot be reconstructed from the ordinal.
export function arrivalTiming(windowStartMs, rate, ordinal, dispatchedMs, completedMs) {
  const dueMs = windowStartMs + (ordinal * 1000) / rate;
  const serviceMs = completedMs - dispatchedMs;
  const dispatchDelayMs = Math.max(0, dispatchedMs - dueMs);
  return { dispatchDelayMs, serviceMs, arrivalMs: dispatchDelayMs + serviceMs };
}

// The public and mixed k6 paths see the same Kernel Problem. A generic
// unavailability response or a malformed error body is not a measured timeout.
export function timeoutResponse(response) {
  if (response.error_code === 1050 || response.status === 408 || response.status === 504) return true;
  if (response.status !== 503) return false;
  try {
    return response.json()?.code === 'deadline_exceeded';
  } catch {
    return false;
  }
}

export function arrivalCounts(offered, dispatched, correct, failed, timedOut, seconds) {
  return {
    offered,
    dispatched,
    completed: correct + failed,
    timedOut,
    unissued: offered - dispatched,
    unfinished: dispatched - correct - failed,
    correct,
    failed,
    correctPerSecond: correct / seconds,
    allCorrect: offered > 0 && offered === dispatched && correct === offered && failed === 0 && timedOut === 0,
  };
}
