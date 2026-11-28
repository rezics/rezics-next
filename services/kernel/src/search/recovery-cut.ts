/** A native read cut travels only between the admitted result, its HTTP projection and its own Suggest reads. */
export type RecoveryCut = Readonly<{ owner: object; asOf: string; digest: string }>;

const cuts = new WeakMap<object, RecoveryCut>();

export function recordRecoveryCut(observation: object, cut: RecoveryCut): void {
  cuts.set(observation, cut);
}

export function recoveryCut(observation: object): RecoveryCut | undefined {
  return cuts.get(observation);
}

export function carryRecoveryCut<T extends object>(source: object, target: T): T {
  const cut = recoveryCut(source);
  if (cut) cuts.set(target, cut);
  return target;
}

export function sameRecoveryCut(
  parent: RecoveryCut,
  at: string,
  part: RecoveryCut | undefined,
  partAt: string,
): boolean {
  return parent.asOf === at && part?.owner === parent.owner && part.asOf === partAt && part.digest === parent.digest;
}
