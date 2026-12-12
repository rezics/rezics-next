import type { CreditDependents } from './credit-dependent-run.ts';

type Lookup = (creators: readonly string[]) => Promise<CreditDependents>;
type WaitingLookup = {
  creators: readonly string[];
  finishProbe: (empty: boolean) => void;
};

/** Share a fresh absence observation among concurrent relay turns on one physical generation. */
export function batchCreditDependentLookups(
  read: Lookup,
  empty: (creators: readonly string[]) => Promise<boolean>,
): Lookup {
  let active = 0;
  let pending: WaitingLookup[] = [];
  let pendingKeys = 0;

  async function direct(creators: readonly string[]) {
    active++;
    try {
      return await read(creators);
    } finally {
      active--;
    }
  }

  async function flush() {
    // Later arrivals need an observation made after they became ready.
    const batch = pending;
    pending = [];
    pendingKeys = 0;

    let provenEmpty = false;
    if (batch.length > 1) {
      const creators = [...new Set(batch.flatMap((request) => request.creators))];
      active++;
      try {
        provenEmpty = await empty(creators);
      } catch {
        // The ordinary lookup owns failures. An incomplete optional read proves nothing.
      } finally {
        active--;
      }
    }
    for (const request of batch) request.finishProbe(provenEmpty);
  }

  return async (creators) => {
    // Idle and oversized requests go straight to the ordinary reader.
    if (!active || !creators.length || pending.length >= 16 || pendingKeys + creators.length > 256)
      return direct(creators);

    const keys = [...creators];
    const provenEmpty = await new Promise<boolean>((finishProbe) => {
      if (!pending.length) setImmediate(flush);
      pending.push({ creators: keys, finishProbe });
      pendingKeys += keys.length;
    });
    // Run any fallback in this home's own async context.
    return provenEmpty ? [] : direct(keys);
  };
}
