import { AsyncLocalStorage } from 'node:async_hooks';
import type { RelayScheduleObservation } from '../events/relays.ts';

type Observer = (observation: RelayScheduleObservation) => void;
const observer = new AsyncLocalStorage<Observer>();

/** Trusted fixture composition can observe the ordinary runner started in this scope. */
export function withSubjectScheduleObservation<T>(observe: Observer, start: () => T): T {
  return observer.run(observe, start);
}

export function currentSubjectScheduleObservation(): Observer | undefined {
  return observer.getStore();
}
