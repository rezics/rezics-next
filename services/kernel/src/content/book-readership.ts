// Internal arithmetic for one synthetic observation only. No collection or disclosure contract.
// The fixture supplies canonical, eligible hosted works and their exact admitted tag keys.
// Only qualified supports enter the fixture. Account exclusions cover opt-out and erasure.
type Work = {
  workId: string;
  completedSerial: boolean;
  tagKeys: readonly string[];
};

type Support = {
  supportId: string;
  accountId: string;
  workId: string;
  openedAtMs: number;
};

export type BookReadershipFixture = {
  cutMs: number;
  nowMs: number;
  nextCutDueMs: number;
  currentComplete: boolean;
  previousComplete: boolean;
  works: readonly Work[];
  supports: readonly Support[];
  withdrawnSupportIds: readonly string[];
  excludedAccountIds: readonly string[];
  limit: number;
};

const day = 86_400_000;
const week = 7 * day;
// Fixture cost bounds only. Never truncate input or use these as disclosure thresholds.
const maxSupports = 4096;

function key(value: string) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

function validCut(input: BookReadershipFixture) {
  const { cutMs, nowMs, nextCutDueMs } = input;
  return (
    input.currentComplete === true &&
    input.previousComplete === true &&
    Number.isSafeInteger(cutMs) &&
    Number.isSafeInteger(cutMs - 2 * week) &&
    cutMs % day === 0 &&
    Number.isSafeInteger(nowMs) &&
    Number.isSafeInteger(nextCutDueMs) &&
    cutMs <= nowMs &&
    nowMs < nextCutDueMs
  );
}

type WorkCount = { workId: string; current: number; previous: number };

function popular(a: WorkCount, b: WorkCount) {
  return b.current - a.current || compareKey(a.workId, b.workId);
}

function compareKey(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function trending(a: WorkCount, b: WorkCount) {
  // Positive denominators only. Both products are bounded by maxSupports squared.
  const left = (a.current - a.previous) * b.previous;
  const right = (b.current - b.previous) * a.previous;
  return right - left || compareKey(a.workId, b.workId);
}

// Replay the full corrected fixture at event time. Exclusions must accompany every replay,
// including late supports. No reader identities or reusable state escape the calculation.
export function calculateBookReadership(input: BookReadershipFixture) {
  const { works, supports, withdrawnSupportIds, excludedAccountIds, limit, cutMs } = input;
  if (
    !validCut(input) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 16 ||
    works.length > 256 ||
    supports.length > maxSupports ||
    withdrawnSupportIds.length > maxSupports ||
    excludedAccountIds.length > maxSupports ||
    !withdrawnSupportIds.every(key) ||
    !excludedAccountIds.every(key)
  )
    return null;

  const population = new Map<string, { work: Work; current: Set<string>; previous: Set<string> }>();
  const tags = new Map<string, Set<string>>();
  for (const work of works) {
    if (
      !key(work.workId) ||
      population.has(work.workId) ||
      typeof work.completedSerial !== 'boolean' ||
      work.tagKeys.length > 16 ||
      !work.tagKeys.every(key)
    )
      return null;
    population.set(work.workId, { work, current: new Set(), previous: new Set() });
    for (const tag of work.tagKeys) {
      if (!tags.has(tag)) tags.set(tag, new Set());
    }
  }

  const withdrawn = new Set(withdrawnSupportIds);
  const excluded = new Set(excludedAccountIds);
  const seen = new Map<string, Support>();
  for (const support of supports) {
    const { supportId, accountId, workId, openedAtMs } = support;
    if (!key(supportId) || !key(accountId) || !key(workId) || !Number.isSafeInteger(openedAtMs)) return null;
    if (withdrawn.has(supportId)) continue;
    const prior = seen.get(supportId);
    if (prior) {
      if (prior.accountId !== accountId || prior.workId !== workId || prior.openedAtMs !== openedAtMs) return null;
      continue;
    }
    seen.set(supportId, support);
    const target = population.get(workId);
    if (!target || excluded.has(accountId) || openedAtMs < cutMs - 2 * week || openedAtMs >= cutMs) continue;
    if (openedAtMs < cutMs - week) target.previous.add(accountId);
    else target.current.add(accountId);
  }

  const counts: WorkCount[] = [];
  const completed: WorkCount[] = [];
  for (const { work, current, previous } of population.values()) {
    const count = { workId: work.workId, current: current.size, previous: previous.size };
    counts.push(count);
    if (work.completedSerial) completed.push(count);
    for (const tag of work.tagKeys) {
      const readers = tags.get(tag)!;
      for (const account of current) readers.add(account);
    }
  }

  return {
    cutMs,
    popular: counts.sort(popular).slice(0, limit),
    popularCompleted: completed.sort(popular).slice(0, limit),
    trending: counts
      .filter(({ current, previous }) => previous > 0 && current > previous)
      .sort(trending)
      .slice(0, limit),
    popularTags: Array.from(tags, ([tagKey, readers]) => ({ tagKey, current: readers.size }))
      .sort((a, b) => b.current - a.current || compareKey(a.tagKey, b.tagKey))
      .slice(0, limit),
  };
}
