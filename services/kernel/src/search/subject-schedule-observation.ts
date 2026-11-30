import { AsyncLocalStorage } from 'node:async_hooks';
import type { RelayProjectionObservation, RelayScheduleObservation } from '../events/relays.ts';

type Observer = (observation: RelayScheduleObservation) => void;
type ProjectObserver = (observation: RelayProjectionObservation) => void;
const observers = new AsyncLocalStorage<{ schedule: Observer; projection?: ProjectObserver }>();

/** Trusted fixture composition can observe the ordinary runner started in this scope. */
export function withSubjectScheduleObservation<T>(schedule: Observer, start: () => T, projection?: ProjectObserver): T {
  return observers.run({ schedule, ...(projection ? { projection } : {}) }, start);
}

export function currentSubjectScheduleObservation(): Observer | undefined {
  return observers.getStore()?.schedule;
}

export function currentSubjectProjectionObservation(): ProjectObserver | undefined {
  return observers.getStore()?.projection;
}
