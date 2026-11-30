import type { RelayScheduleObservation } from '../../../src/events/relays.ts';

export interface SubjectScheduleSample {
  events: RelayScheduleObservation[];
  dropped: number;
  /** Monotonic clock of the process that produced the events. */
  sampledAtMs: number;
}

const scanHomes = (event: RelayScheduleObservation) => (event.kind === 'scan' ? event.homes.length : 0);

/** Keep a suffix of complete events in arrival order, including across runner sessions. */
export function createSubjectScheduleCapture({ maxEvents = 2048, maxHomes = 8192 } = {}) {
  if (!Number.isSafeInteger(maxEvents) || maxEvents < 1 || !Number.isSafeInteger(maxHomes) || maxHomes < 1)
    throw new RangeError('Subject schedule limits must be positive integers');
  const retained = new Array<RelayScheduleObservation | undefined>(maxEvents);
  let oldest = 0;
  let size = 0;
  let homes = 0;
  let dropped = 0;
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
    snapshot(): SubjectScheduleSample {
      const sampledAtMs = performance.now();
      const events = Array.from({ length: size }, (_, offset) => retained[(oldest + offset) % maxEvents]!);
      return { events: structuredClone(events), dropped, sampledAtMs };
    },
  };
}
