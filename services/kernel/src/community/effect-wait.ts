import { DBOS } from '@dbos-inc/dbos-sdk';

/** A native page never waits in memory for another participant. Its next
 * attempt rechecks the original source, including any lost acknowledgement. */
export class CommunityEffectWait extends Error {
  constructor(readonly seconds: number) {
    super('Community source is still retained');
  }
}

export async function waitForCommunitySource(seconds: number): Promise<void> {
  // Preserve the timer of a previously enqueued generic effect.
  if (DBOS.workflowID) return DBOS.sleep(seconds * 1000);
  throw new CommunityEffectWait(seconds);
}
