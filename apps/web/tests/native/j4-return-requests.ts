// Counters stay with the Playwright request that began the work, including across another click.
export function newBudget() {
  return {
    submitted: 0, admissions: 0, bodies: 0, positions: 0, finished: 0, failed: 0, rejected: 0,
    scriptLoads: 0, navigation: 0, errors: 0,
  };
}

export class ReturnRequests<T extends object> {
  readonly entry = newBudget();
  readonly follow = newBudget();
  active = this.entry;
  private owners = new Map<T, ReturnType<typeof newBudget>>();
  outsideFinished = 0;
  outsideFailed = 0;
  outsideRejected = 0;

  begin(r: T, kind: 'admissions' | 'bodies' | 'positions' | 'other') {
    if (this.owners.has(r)) throw new Error('Duplicate native request event');
    this.owners.set(r, this.active);
    this.active.submitted++;
    if (kind !== 'other') this.active[kind]++;
  }

  reject(r: T) {
    const bucket = this.owners.get(r);
    if (bucket) bucket.rejected++;
    else this.outsideRejected++;
  }

  finish(r: T, failed: boolean) {
    const bucket = this.owners.get(r);
    if (bucket) {
      bucket[failed ? 'failed' : 'finished']++;
      this.owners.delete(r);
    } else if (failed) this.outsideFailed++;
    else this.outsideFinished++;
  }

  get unsettled() {
    return this.owners.size;
  }
}

export function browserComplete(counts: ReturnType<typeof newBudget>) {
  return counts.submitted === counts.finished && counts.admissions === 1 && counts.bodies === 1 &&
    counts.positions === 1 && !counts.failed && !counts.rejected && !counts.navigation && !counts.errors;
}

export function currentOwner(access: { actorId: string | null; authenticated: boolean } | undefined, viewer: string) {
  return access?.authenticated === true && access.actorId === viewer;
}

export function withinReturn(
  times: { begin: number; end: number } | undefined,
  restored: number | null,
) {
  return !!times && restored !== null && Number.isFinite(restored) &&
    0 <= times.begin && times.begin <= times.end && times.end <= restored;
}
