const outcomes = new Set(['read', 'busy', 'stopped', 'failed', 'interrupted', 'parked']);
const isTime = (value) => Number.isFinite(value) && value >= 0;
const isPartition = (value) => Number.isInteger(value) && value >= 0 && value < 4096;
const isThrough = (value) => typeof value === 'string' && /^(0|[1-9]\d{0,18})$/.test(value);

export function validSubjectParkFields({ resumed, parkedGrantSequence, sequence }) {
  if (resumed === undefined) return parkedGrantSequence === undefined;
  return (
    resumed === true &&
    Number.isSafeInteger(parkedGrantSequence) &&
    parkedGrantSequence >= 0 &&
    parkedGrantSequence < sequence
  );
}

/** Convert one clock's sequenced scheduler evidence to observed ready spans and complete grant turns. */
export function subjectScheduleReadout({ intervalMs, consumer, observations }) {
  if (
    !Array.isArray(intervalMs) ||
    intervalMs.length !== 2 ||
    !intervalMs.every(isTime) ||
    intervalMs[0] >= intervalMs[1] ||
    typeof consumer !== 'string' ||
    !consumer ||
    !Array.isArray(observations)
  )
    throw new Error('Subject scheduling evidence requires a capture interval, consumer and observations');

  const [start, end] = intervalMs;
  const readiness = [];
  const turns = [];
  const readyWaits = [];
  const parkedWaits = [];
  const claims = new Map();
  const parked = new Map();
  let observedParking = false;
  let readyHeads = new Map();
  let ready = null;
  let previous;

  function censor() {
    ready = null;
    readyHeads.clear();
    claims.clear();
    parked.clear();
  }

  for (const edge of observations) {
    if (
      !edge ||
      typeof edge.session !== 'string' ||
      !edge.session ||
      !Number.isSafeInteger(edge.sequence) ||
      edge.sequence < 0 ||
      typeof edge.consumer !== 'string' ||
      !edge.consumer ||
      !isTime(edge.atMs) ||
      (previous && edge.atMs < previous.atMs)
    )
      throw new Error('Invalid or unordered Subject scheduler observation');

    if (previous) {
      const sameSession = edge.session === previous.session;
      if (sameSession && edge.sequence <= previous.sequence)
        throw new Error('Subject scheduler observation sequence must increase');
      if (!sameSession || edge.sequence !== previous.sequence + 1) censor();
      else if (ready !== null) {
        // Each contiguous edge bounds the preceding state, even when it is for another consumer.
        const from = Math.max(start, previous.atMs);
        const to = Math.min(end, edge.atMs);
        if (from < to) {
          const last = readiness.at(-1);
          if (last?.homes === ready && last.intervalMs[1] === from) last.intervalMs[1] = to;
          else readiness.push({ intervalMs: [from, to], homes: ready });
        }
      }
    }
    previous = edge;
    if (edge.consumer !== consumer) continue;

    if (edge.kind === 'scan') {
      if (
        !Array.isArray(edge.homes) ||
        !edge.homes.every(
          (home) =>
            isPartition(home?.partition) &&
            isThrough(home.through) &&
            !claims.has(home.partition) &&
            !parked.has(home.partition),
        )
      )
        throw new Error('Invalid ready homes in Subject scheduler scan');
      const next = new Map();
      for (const { partition, through } of edge.homes) {
        if (next.has(partition) && next.get(partition).through !== through)
          throw new Error('Conflicting head positions in Subject scheduler scan');
        const prior = readyHeads.get(partition);
        next.set(partition, prior?.through === through ? prior : { through, observedReadyAtMs: edge.atMs });
      }
      readyHeads = next;
      ready = [...next.keys()].sort((a, b) => a - b);
    } else if (edge.kind === 'claim') {
      const { partition, through, resumed, parkedGrantSequence } = edge;
      if (!isPartition(partition) || !isThrough(through) || claims.has(partition) || !validSubjectParkFields(edge))
        throw new Error('Invalid or overlapping Subject scheduler claim');
      const suspended = parked.get(partition);
      if (
        suspended &&
        (!resumed ||
          (suspended.claim &&
            (suspended.claim.sequence !== parkedGrantSequence || suspended.claim.turn.through !== through)))
      )
        throw new Error('Subject scheduler claim conflicts with its parked home');
      if (resumed) {
        observedParking = true;
        parked.delete(partition);
        if (suspended?.claim && suspended.release.atMs >= start && edge.atMs <= end)
          parkedWaits.push({
            partition,
            through,
            session: edge.session,
            parkedGrantSequence,
            parkedSequence: suspended.release.sequence,
            resumedGrantSequence: edge.sequence,
            parkedAtMs: suspended.release.atMs,
            resumedAtMs: edge.atMs,
            observedParkedMs: edge.atMs - suspended.release.atMs,
          });
      }
      claims.set(partition, {
        sequence: edge.sequence,
        turn: { partition, through, claimedAtMs: edge.atMs, ...(resumed && { resumed, parkedGrantSequence }) },
      });
      const head = readyHeads.get(partition);
      if (!resumed && head?.through === through && head.observedReadyAtMs >= start && edge.atMs <= end)
        readyWaits.push({
          partition,
          through,
          observedReadyAtMs: head.observedReadyAtMs,
          claimedAtMs: edge.atMs,
          observedReadyToClaimMs: edge.atMs - head.observedReadyAtMs,
        });
      readyHeads.delete(partition);
      if (ready?.includes(partition)) ready = ready.filter((home) => home !== partition);
    } else if (edge.kind === 'release') {
      const { partition, outcome } = edge;
      if (!isPartition(partition) || !outcomes.has(outcome)) throw new Error('Invalid Subject scheduler release');
      const claim = claims.get(partition);
      claims.delete(partition);
      if (outcome === 'parked') {
        if (parked.has(partition)) throw new Error('Subject scheduler released an already parked home');
        observedParking = true;
        parked.set(partition, { claim, release: edge });
      }
      if (claim && claim.turn.claimedAtMs >= start && edge.atMs <= end)
        turns.push({ ...claim.turn, releasedAtMs: edge.atMs, outcome });
    } else if (edge.kind === 'reset') {
      // The ready set is discarded; already claimed turns can release while pause/stop drains.
      ready = null;
      readyHeads.clear();
      parked.clear();
    } else {
      throw new Error('Unknown Subject scheduler observation');
    }
  }

  return { readiness, turns, readyWaits, ...(observedParking && { parkedWaits }) };
}
