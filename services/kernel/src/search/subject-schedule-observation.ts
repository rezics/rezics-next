import { AsyncLocalStorage } from 'node:async_hooks';
import type { RelayProjectionObservation, RelayScheduleObservation } from '../events/relays.ts';

type Observer = (observation: RelayScheduleObservation) => void;
type ProjectObserver = (observation: RelayProjectionObservation) => void;
export type SubjectTransportMode = 'durable-ready';
const observers = new AsyncLocalStorage<{
  schedule: Observer;
  projection?: ProjectObserver;
  transportMode?: SubjectTransportMode;
}>();

/** Trusted fixture composition can observe the ordinary runner started in this scope. */
export function withSubjectScheduleObservation<T>(
  schedule: Observer,
  start: () => T,
  projection?: ProjectObserver,
  transportMode?: SubjectTransportMode,
): T {
  return observers.run({ schedule, ...(projection && { projection }), ...(transportMode && { transportMode }) }, start);
}

export function currentSubjectScheduleObservation(): Observer | undefined {
  return observers.getStore()?.schedule;
}

export function currentSubjectProjectionObservation(): ProjectObserver | undefined {
  return observers.getStore()?.projection;
}

export function currentSubjectTransportMode(): SubjectTransportMode | undefined {
  return observers.getStore()?.transportMode;
}
