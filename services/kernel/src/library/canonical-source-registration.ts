/** One committed Semantic advance at a particular native source fence.
 * Never retained across workflows or used to authorize a read. */
export type RegistrationAdvance = Readonly<{ fence: string; transaction: string }>;
export type SourceTurn = 'ready' | 'more' | 'unavailable' | RegistrationAdvance;

/** A segment ends at the first stall or its step limit. A stall after a
 * mutation can hand off that mutation once. A fresh segment has no credit. */
export function registrationHandoff(
  fence: string,
  transaction: string | undefined,
  last: boolean,
  previous?: RegistrationAdvance,
) {
  if (transaction && !last) return { step: { fence, transaction } };
  return { successor: transaction ?? (previous?.fence === fence ? previous.transaction : undefined) };
}

export async function runSourceSegment(step: (last: boolean, previous?: RegistrationAdvance) => Promise<SourceTurn>) {
  let previous: RegistrationAdvance | undefined;
  for (let turn = 0; turn < 16; turn++) {
    const result = await step(turn === 15, previous);
    if (typeof result === 'string') return result;
    previous = result;
  }
  return 'more';
}
