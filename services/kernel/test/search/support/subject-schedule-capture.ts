import type { RelayProjectionObservation, RelayScheduleObservation } from '../../../src/events/relays.ts';

export interface SubjectScheduleSample {
  events: RelayScheduleObservation[];
  dropped: number;
  /** Monotonic clock of the process that produced the events. */
  sampledAtMs: number;
  /** Separate bounded projection stream on the same worker clock. */
  projections?: { events: RelayProjectionObservation[]; dropped: number };
}

type Claim = Extract<RelayScheduleObservation, { kind: 'claim' }>;

/** Bound the interval in which a held grant overlaps a different Book's completed grant on one worker clock. */
export function observeIndependentSubjectGrant(
  sample: SubjectScheduleSample,
  held: Claim,
  heldObservedAtMs: number,
  other: { home: number; birthPosition: bigint },
) {
  if (
    held.partition === other.home ||
    !Number.isFinite(heldObservedAtMs) ||
    !Number.isFinite(sample.sampledAtMs) ||
    heldObservedAtMs < held.atMs ||
    heldObservedAtMs >= sample.sampledAtMs
  )
    return;

  const start = sample.events.findIndex((event) => event.session === held.session && event.sequence === held.sequence);
  const heldClaim = sample.events[start];
  if (
    heldClaim?.kind !== 'claim' ||
    heldClaim.consumer !== held.consumer ||
    heldClaim.partition !== held.partition ||
    heldClaim.through !== held.through ||
    heldClaim.atMs !== held.atMs
  )
    return;

  let previous: RelayScheduleObservation = heldClaim;
  let independentClaim: Claim | undefined;
  for (let offset = start + 1; offset < sample.events.length; offset++) {
    const event = sample.events[offset]!;
    if (
      event.session !== heldClaim.session ||
      event.sequence !== previous.sequence + 1 ||
      !Number.isFinite(event.atMs) ||
      event.atMs < previous.atMs ||
      event.atMs > sample.sampledAtMs ||
      event.kind === 'reset'
    )
      return;

    previous = event;
    if (event.consumer !== heldClaim.consumer || event.kind === 'scan') continue;
    if (event.partition === heldClaim.partition) return;
    if (event.partition !== other.home) continue;
    if (event.kind === 'claim') {
      if (independentClaim) return;
      independentClaim = event;
      continue;
    }

    const claim = independentClaim;
    independentClaim = undefined;
    if (
      claim &&
      claim.atMs > heldObservedAtMs &&
      event.outcome === 'read' &&
      /^(0|[1-9]\d{0,18})$/.test(claim.through) &&
      BigInt(claim.through) >= other.birthPosition
    )
      return {
        intervalMs: [heldObservedAtMs, event.atMs] as const,
        heldClaim,
        independentClaim: claim,
        independentRelease: event,
        observations: sample.events.slice(start, offset + 1),
      };
  }
}

const scanHomes = (event: RelayScheduleObservation) => (event.kind === 'scan' ? event.homes.length : 0);

/** Keep a suffix of complete events in arrival order, including across runner sessions. */
export function createSubjectScheduleCapture({ maxEvents = 2048, maxHomes = 8192, maxProjectionEvents = 1024 } = {}) {
  if (![maxEvents, maxHomes, maxProjectionEvents].every((limit) => Number.isSafeInteger(limit) && limit > 0))
    throw new RangeError('Subject schedule limits must be positive integers');
  const retained = new Array<RelayScheduleObservation | undefined>(maxEvents);
  const retainedProjections = new Array<RelayProjectionObservation | undefined>(maxProjectionEvents);
  let oldest = 0;
  let size = 0;
  let homes = 0;
  let dropped = 0;
  let projectionCount = 0;
  return {
    observe(event: RelayScheduleObservation): void {
      const addedHomes = scanHomes(event);
      while (size > 0 && (size === maxEvents || homes + addedHomes > maxHomes)) {
        homes -= scanHomes(retained[oldest]!);
        retained[oldest] = undefined;
        oldest = (oldest + 1) % maxEvents;
        size--;
        dropped++;
      }
      if (addedHomes > maxHomes) {
        dropped++;
        return;
      }
      retained[(oldest + size) % maxEvents] = event;
      size++;
      homes += addedHomes;
    },
    observeProjection(event: RelayProjectionObservation): void {
      retainedProjections[projectionCount % maxProjectionEvents] = event;
      projectionCount++;
    },
    snapshot(): SubjectScheduleSample {
      const sampledAtMs = performance.now();
      const events = Array.from({ length: size }, (_, offset) => retained[(oldest + offset) % maxEvents]!);
      const sample: SubjectScheduleSample = { events: structuredClone(events), dropped, sampledAtMs };
      if (projectionCount > 0) {
        const retainedCount = Math.min(projectionCount, maxProjectionEvents);
        const dropped = projectionCount - retainedCount;
        const events = Array.from(
          { length: retainedCount },
          (_, offset) => retainedProjections[(dropped + offset) % maxProjectionEvents]!,
        );
        sample.projections = { events: structuredClone(events), dropped };
      }
      return sample;
    },
  };
}
