import { validSubjectParkFields } from './subject-schedule-observations.mjs';

const kinds = new Set(['scan', 'claim', 'release', 'reset']);
const outcomes = new Set(['read', 'busy', 'stopped', 'failed', 'interrupted', 'parked']);
const nativeMaximum = 9_223_372_036_854_775_807n;
const isTime = (value) => Number.isFinite(value) && value >= 0;
const isHome = (value) => Number.isInteger(value) && value >= 0 && value < 4096;
const isIdentity = (value) => typeof value === 'string' && value.length > 0;

function position(value) {
  if (typeof value === 'string' && /^(0|[1-9]\d{0,18})$/.test(value)) value = BigInt(value);
  return typeof value === 'bigint' && value >= 0n && value <= nativeMaximum ? value : undefined;
}

/** Measure raw worker-clock spans backed by Books proved outstanding on both sides of the interval. */
export function summarizeSubjectWorkerBacklog({ intervalMs, consumer, observations, anchorBirths }) {
  if (
    !Array.isArray(intervalMs) ||
    intervalMs.length !== 2 ||
    !intervalMs.every(isTime) ||
    intervalMs[0] >= intervalMs[1] ||
    !isIdentity(consumer) ||
    !Array.isArray(observations) ||
    !Array.isArray(anchorBirths)
  )
    throw new Error('Subject worker backlog requires an interval, consumer, observations and Book anchors');

  const earliestBirths = new Map();
  for (const birth of anchorBirths) {
    const point = position(birth?.position);
    if (!isHome(birth?.home) || point === undefined || point === 0n) throw new Error('Invalid Subject Book anchor');
    const prior = earliestBirths.get(birth.home);
    if (prior === undefined || point < prior) earliestBirths.set(birth.home, point);
  }

  const [start, end] = intervalMs;
  const duration = end - start;
  const grants = new Map();
  const parked = new Map();
  const backedDurations = new Map();
  const grantDurations = new Map();
  let readyHeads;
  let previous;
  let readyObservedMs = 0;
  let withAnchorMs = 0;
  let backedThrough = start;
  let brokenInWindow = false;
  let exactGrants = false;
  let exactGrantMs = 0;
  let grantObservedMs = 0;

  for (const edge of observations) {
    if (
      !edge ||
      !isIdentity(edge.session) ||
      !isIdentity(edge.consumer) ||
      !Number.isSafeInteger(edge.sequence) ||
      edge.sequence < 0 ||
      !isTime(edge.atMs) ||
      (previous && edge.atMs < previous.atMs) ||
      !kinds.has(edge.kind)
    )
      throw new Error('Invalid or unordered Subject scheduler observation');

    const sameSession = previous?.session === edge.session;
    if (sameSession && edge.sequence <= previous.sequence)
      throw new Error('Subject scheduler observation sequence must increase');
    if (sameSession && edge.sequence === previous.sequence + 1) {
      const from = Math.max(start, previous.atMs);
      const to = Math.min(end, edge.atMs);
      if (from < to) {
        const elapsed = to - from;
        if (readyHeads !== undefined) {
          readyObservedMs += elapsed;
          let backedHomes = 0;
          for (const [home, birth] of earliestBirths) {
            const through = readyHeads.get(home);
            if (through !== undefined && through >= birth) backedHomes++;
          }
          // Each span belongs to one bin. Zero means no anchored Book, not an empty ready queue.
          backedDurations.set(backedHomes, (backedDurations.get(backedHomes) ?? 0) + elapsed);
          if (backedHomes) {
            withAnchorMs += elapsed;
            if (from === backedThrough) backedThrough = to;
          }
        }
        if (exactGrants || grants.size > 0) {
          grantObservedMs += elapsed;
          if (exactGrants) exactGrantMs += elapsed;
          grantDurations.set(grants.size, (grantDurations.get(grants.size) ?? 0) + elapsed);
        }
      }
    } else {
      if (previous && edge.atMs > start && edge.atMs < end) brokenInWindow = true;
      readyHeads = undefined;
      grants.clear();
      parked.clear();
      exactGrants = !sameSession && edge.sequence === 0;
    }
    previous = edge;

    if (edge.kind === 'reset') {
      if (edge.atMs > start && edge.atMs < end) brokenInWindow = true;
      // Pause clears the ready scan, but observed grants can still drain.
      readyHeads = undefined;
      continue;
    }
    if (edge.consumer !== consumer) continue;

    if (edge.kind === 'scan') {
      if (!Array.isArray(edge.homes)) throw new Error('Invalid Subject ready scan');
      const next = new Map();
      for (const home of edge.homes) {
        const through = typeof home?.through === 'string' ? position(home.through) : undefined;
        if (
          !isHome(home?.partition) ||
          through === undefined ||
          grants.has(home.partition) ||
          parked.has(home.partition)
        )
          throw new Error('Invalid home in a Subject ready scan');
        const prior = next.get(home.partition);
        if (prior !== undefined && prior !== through)
          throw new Error('Conflicting head positions in Subject ready scan');
        next.set(home.partition, through);
      }
      readyHeads = next;
    } else if (edge.kind === 'claim') {
      if (
        !isHome(edge.partition) ||
        typeof edge.through !== 'string' ||
        position(edge.through) === undefined ||
        grants.has(edge.partition) ||
        !validSubjectParkFields(edge)
      )
        throw new Error('Invalid or overlapping Subject scheduler claim');
      const parkedGrant = parked.get(edge.partition);
      if (
        parked.has(edge.partition) &&
        (!edge.resumed || (parkedGrant !== undefined && edge.parkedGrantSequence !== parkedGrant))
      )
        throw new Error('Subject scheduler claim conflicts with its parked home');
      parked.delete(edge.partition);
      grants.set(edge.partition, edge.sequence);
      readyHeads?.delete(edge.partition);
    } else {
      if (!isHome(edge.partition) || !outcomes.has(edge.outcome)) throw new Error('Invalid Subject scheduler release');
      const grant = grants.get(edge.partition);
      if (!grants.delete(edge.partition) && exactGrants) throw new Error('Subject scheduler release lacks its claim');
      if (edge.outcome === 'parked') parked.set(edge.partition, grant);
    }
  }

  return {
    intervalMs,
    consumer,
    ready: {
      observedMs: readyObservedMs,
      unobservedMs: Math.max(0, duration - readyObservedMs),
      withAnchorMs,
      continuouslyBacked: !brokenInWindow && backedThrough === end,
      byBackedHomesAtLeast: [...backedDurations]
        .sort(([left], [right]) => left - right)
        .map(([homesAtLeast, durationMs]) => ({ homesAtLeast, durationMs })),
    },
    busy: {
      observedMs: grantObservedMs,
      unobservedMs: Math.max(0, duration - grantObservedMs),
      exactMs: exactGrantMs,
      byGrantsAtLeast: [...grantDurations]
        .sort(([left], [right]) => left - right)
        .map(([grantsAtLeast, durationMs]) => ({ grantsAtLeast, durationMs })),
    },
  };
}
