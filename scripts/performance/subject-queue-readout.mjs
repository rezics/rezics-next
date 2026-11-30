import { subjectScheduleReadout } from './subject-schedule-observations.mjs';

const phaseStates = ['ready', 'backoff', 'processing'];
const isTime = (value) => Number.isFinite(value) && value >= 0;
const isHome = (value) => Number.isInteger(value) && value >= 0 && value < 4096;
const isEpoch = (value) => Number.isSafeInteger(value) && value > 0;
const isPosition = (value) => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
const isIdentity = (value) => typeof value === 'string' && value.length > 0;

function bounds(interval) {
  if (!Array.isArray(interval) || interval.length !== 2 || !interval.every(isTime) || interval[0] >= interval[1])
    throw new Error('Expected an increasing capture interval in milliseconds');
  return interval;
}

/** Each supplied span asserts continuous observation. Only gaps are unobserved. */
function readSpans(spans, [start, end], observe) {
  const clipped = spans
    .map((span) => {
      const [from, to] = bounds(span.intervalMs);
      return { span, from: Math.max(from, start), to: Math.min(to, end) };
    })
    .filter(({ from, to }) => from < to)
    .sort((a, b) => a.from - b.from);
  let cursor = start;
  let gap = 0;
  for (const { span, from, to } of clipped) {
    if (from < cursor) throw new Error('Overlapping Subject queue intervals');
    gap += from - cursor;
    observe(span, to - from);
    cursor = to;
  }
  return gap + Math.max(0, end - cursor);
}

function inWindow(at, [start, end]) {
  return isTime(at) && at >= start && at <= end;
}

function observedEnqueueBracket(bracket, interval) {
  return (
    Array.isArray(bracket) &&
    bracket.length === 2 &&
    bracket.every((at) => inWindow(at, interval)) &&
    bracket[0] <= bracket[1]
  );
}

function age(durableAt, frontier, interval) {
  const frontierAt = frontier?.atMs;
  return frontier?.timing === undefined &&
    inWindow(durableAt, interval) &&
    inWindow(frontierAt, interval) &&
    frontierAt >= durableAt
    ? frontierAt - durableAt
    : null;
}

function ageBounds(enqueueBracket, durableAt, frontier, interval) {
  if (!enqueueBracket || frontier?.timing !== 'first-observed') return;
  const [enqueueLower, enqueueUpper] = enqueueBracket;
  const { atMs, previousNegativeReadStartedAtMs: negativeStart } = frontier;
  if (
    !inWindow(negativeStart, interval) ||
    negativeStart > atMs ||
    atMs < enqueueLower ||
    (isTime(durableAt) && (durableAt < enqueueLower || durableAt > Math.min(enqueueUpper, atMs)))
  )
    return;
  return [Math.max(0, negativeStart - enqueueUpper), atMs - enqueueLower];
}

function exactSettlement(point, book, incarnation, interval) {
  if (
    !point ||
    point.id !== book.id ||
    point.home !== book.home ||
    point.incarnation !== incarnation ||
    point.epoch !== book.birth.epoch ||
    !isPosition(point.sourcePosition) ||
    !Number.isSafeInteger(Number(point.sourcePosition)) ||
    BigInt(point.sourcePosition) < BigInt(book.birth.position) ||
    point.physicalVersion !== point.sourcePosition ||
    !isIdentity(point.visibleTransactionId) ||
    point.visibleTransactionId !== point.settledTransactionId ||
    !inWindow(point.atMs, interval)
  )
    return null;
  return point;
}

function coveringCheckpoint(point, book, consumer, interval) {
  if (
    !point ||
    point.consumer !== consumer ||
    point.home !== book.home ||
    point.epoch !== book.birth.epoch ||
    !isPosition(point.position) ||
    BigInt(point.position) < BigInt(book.birth.position) ||
    !inWindow(point.atMs, interval)
  )
    return null;
  return point;
}

/** Reduce a capture for one ordinary Subject consumer and physical incarnation on one clock. */
export function summarizeSubjectQueue(capture) {
  const { consumer, incarnation, books, readiness = [], scheduleObservations } = capture;
  const interval = bounds(capture.intervalMs);
  if (!isIdentity(consumer) || !isIdentity(incarnation) || !Array.isArray(books))
    throw new Error('Subject queue capture requires a consumer, incarnation and Book list');
  const schedule =
    scheduleObservations === undefined
      ? null
      : subjectScheduleReadout({ intervalMs: interval, consumer, observations: scheduleObservations });
  const [start, end] = interval;
  const ids = new Set();
  const bookResults = books.map((book) => {
    const { id, home, birth, enqueueBracketMs, durableAtMs, phases = [] } = book;
    if (!isIdentity(id) || ids.has(id) || !isHome(home) || !isEpoch(birth?.epoch) || !isPosition(birth?.position))
      throw new Error('Invalid or duplicate Subject Book origin');
    ids.add(id);
    const settlement = exactSettlement(book.settlement, book, incarnation, interval);
    const checkpoint = coveringCheckpoint(book.checkpoint, book, consumer, interval);
    const enqueueBracket = observedEnqueueBracket(enqueueBracketMs, interval) ? enqueueBracketMs : undefined;
    const durableToSettlementMs = age(durableAtMs, settlement, interval);
    const durableToCheckpointMs = age(durableAtMs, checkpoint, interval);
    const durableToSettlementBoundsMs = ageBounds(enqueueBracket, durableAtMs, settlement, interval);
    const durableToCheckpointBoundsMs = ageBounds(enqueueBracket, durableAtMs, checkpoint, interval);
    const phasesMs = { ready: 0, backoff: 0, processing: 0 };
    const lower = isTime(durableAtMs) ? Math.max(start, durableAtMs) : start;
    const upper = checkpoint?.atMs ?? end;
    const gap = readSpans(phases, [lower, upper], ({ state }, duration) => {
      if (!phaseStates.includes(state)) throw new Error('Unknown Subject queue phase');
      phasesMs[state] += duration;
    });
    const unobserved = durableToCheckpointMs === null ? null : gap;
    if (unobserved !== 0) {
      for (const phase of phaseStates) {
        if (phasesMs[phase] === 0) phasesMs[phase] = null;
      }
    }
    return {
      id,
      home,
      birth,
      ...(enqueueBracket && { enqueueBracketMs: enqueueBracket }),
      settlement,
      checkpoint,
      durableToSettlementMs,
      durableToCheckpointMs,
      ...(durableToSettlementBoundsMs && { durableToSettlementBoundsMs }),
      ...(durableToCheckpointBoundsMs && { durableToCheckpointBoundsMs }),
      phasesMs: { ...phasesMs, unobserved },
    };
  });

  const readyMs = [0, 0, 0, 0];
  const unobservedMs = readSpans([...readiness, ...(schedule?.readiness ?? [])], interval, ({ homes }, duration) => {
    if (!Array.isArray(homes) || !homes.every(isHome)) throw new Error('Invalid ready Subject homes');
    readyMs[Math.min(3, new Set(homes).size)] += duration;
  });
  const [zeroMs, oneMs, twoMs, threeOrMoreMs] = readyMs;
  const duration = end - start;
  return {
    intervalMs: interval,
    consumer,
    incarnation,
    books: bookResults,
    ...(schedule && { observedGrants: schedule.turns, observedReadyWaits: schedule.readyWaits }),
    ...(schedule?.parkedWaits && { observedParkedWaits: schedule.parkedWaits }),
    readiness: {
      zeroMs,
      oneMs,
      twoMs,
      threeOrMoreMs,
      unobservedMs,
      shares: {
        zero: zeroMs / duration,
        one: oneMs / duration,
        two: twoMs / duration,
        threeOrMore: threeOrMoreMs / duration,
        unobserved: unobservedMs / duration,
      },
    },
  };
}
