import { AsyncLocalStorage } from 'node:async_hooks';
import type { AdmissionYield } from '../http/admission.ts';

const admission = new AsyncLocalStorage<AdmissionYield>();
export const withSearchCaptureAdmission = admission.run.bind(admission);

/** Prepared materialization owns one mutable claim until its observation is handed off.
 * Park competing openers before they read that claim. Their queries and cursors stay independent.
 */
export function createPreparedCaptureTurns() {
  const active = new Map<string, Set<() => void>>();
  return async (definition: string, deadline: number, expired: () => Error): Promise<() => void> => {
    const waiting = active.get(definition) ?? new Set<() => void>();
    const release = () => {
      const next = waiting.values().next().value;
      if (next) next();
      else active.delete(definition);
    };
    if (Date.now() >= deadline) throw expired();
    if (!active.has(definition)) {
      active.set(definition, waiting);
      return release;
    }

    let granted = false;
    const ready = Promise.withResolvers<void>();
    const grant = () => {
      waiting.delete(grant);
      granted = true;
      ready.resolve();
    };
    waiting.add(grant);
    const timer = setTimeout(() => ready.reject(expired()), Math.max(1, deadline - Date.now()));
    try {
      const permit = admission.getStore();
      await (permit ? permit(() => ready.promise) : ready.promise);
      if (Date.now() >= deadline) throw expired();
      return release;
    } catch (error) {
      // Admission can fail while reacquiring a permit after the previous opener handed off.
      waiting.delete(grant);
      if (granted) release();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}
