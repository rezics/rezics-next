import { DBOS } from '@dbos-inc/dbos-sdk';
import type { WorkModule } from '../work/registry.ts';
import { advanceSettlement } from './erasure.ts';
import { registerErasureTurns, erasureDispatchAccount } from './erasure-turns.ts';

/** The terminal workflow survives retries and completion is independent of retained DBOS history. */
export const erasureWorkModule: WorkModule = {
  name: 'account_erasure',
  async register(context) {
    const { registerNativeErasureWork, openNativeErasureInTransaction, openNativeErasure } =
      await import('./erasure-native.ts');
    const { mainErasureDelivered } = await import('./main-erasure-dispatch.ts');
    const { registerLiveCopyRecovery } = await import('./live-copy-work.ts');
    await registerLiveCopyRecovery(context);
    registerNativeErasureWork(context);
    const turns = registerErasureTurns(context, 'coordinator');
    const advance = DBOS.registerStep(
      // Earlier recorded step results are booleans. A replayed false owes
      // the fast frontier retry until an actual new observation says otherwise.
      async (progressId: string): Promise<boolean | 'owners'> => {
        const accountId = await erasureDispatchAccount(context.pool, progressId);
        const { value } = await advanceSettlement({ pool: context.pool }, accountId);
        if (value !== 'owners') return value === 'complete';
        return (await mainErasureDelivered(context.pool, accountId)) || 'owners';
      },
      { name: 'access.erasure.advance', retriesAllowed: true, maxAttempts: 10 },
    );
    DBOS.registerWorkflow(
      async (progressId: string) => {
        const bounded = await DBOS.patch('access-erasure-dispatch');
        if (bounded && !(await turns.claim(progressId))) return;
        let intervalMs = 1;
        for (;;) {
          const state = await advance(progressId);
          if (state === true) return;
          // Replay an already recorded sleep at the old operation ordinal.
          if (bounded || (await DBOS.patch('access-erasure-continue'))) {
            // New ACKs and changed late resolutions try the same completion
            // directly. Keep a safety check for a later visible pre-cut charge.
            await turns.post(progressId, state === 'owners' ? 60 : 1);
            return;
          }
          await DBOS.sleep(intervalMs);
          intervalMs = Math.min(intervalMs * 2, 1000);
        }
      },
      { name: 'access.erasure' },
    );
    if (!context.addNativeEffects) throw new Error('Erasure coordination requires transactional admission');
    context.addNativeEffects([
      {
        name: 'account_erasure',
        delivery: 'native',
        async admit(tx, event) {
          const { accountId } = event.data as { accountId: string };
          await turns.admit(tx, await openNativeErasureInTransaction(tx, accountId));
        },
        types: ['com.rezics.access.account-tombstoned.v1'],
        async run(event) {
          const { accountId } = event.data as { accountId: string };
          await turns.open(await openNativeErasure(context.pool, accountId));
        },
      },
    ]);
  },
};
