import { AsyncLocalStorage } from 'node:async_hooks';

/** One maintenance delivery. A moved dependency can request fresh enrollment
 * of the same Book population. It cannot complete or amend the old repair. */
export type BookProjectionRepair = {
  pool: object;
  consumer: object;
  bootstrap: string;
  displaced?: {
    observation: string;
    execution: string;
    partition: number;
    epoch: number;
    position: bigint;
  };
  superseded?: true;
};

export const bookProjectionRepair = new AsyncLocalStorage<BookProjectionRepair>();
