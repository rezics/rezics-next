import { routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import claim from './erasure-claim.sql';
import initialize from './erasure-progress.sql';
import obligation from './erasure-obligation.sql';
import reschedule from './erasure-reschedule.sql';

type Next = { more: boolean; retryEvidence: boolean };

/** Admit in the relay transaction. Never serialize the account as an SDK argument or workflow ID. */
export function registerCommerceErasureService(
  context: WorkContext,
  blockers: { financial: string; policy: string },
  advance: (accountId: string) => Promise<Next>,
) {
  if (!context.addNativeEffects) throw new Error('Commerce erasure requires native effect admission');
  context.addNativeEffects([
    {
      name: 'commerce_erasure',
      delivery: 'native',
      types: ['com.rezics.access.account-tombstoned.v1'],
      async admit(tx, event) {
        const accountId = (event.data as { accountId: string }).accountId;
        const route = routeOf(accountId);
        if (route === null) throw new TypeError('Invalid Commerce erasure subject');
        const key = { route, account_id: accountId };
        const barrier = await obligation.run(tx, key);
        if (barrier?.version !== 1)
          throw new Error('Commerce erasure requires the committed native version 1 tombstone');
        await initialize.run(tx, { ...key, had_data: false });
      },
    },
  ]);

  async function step() {
    const job = await claim.run(context.pool);
    if (!job) return false;
    const next = await advance(job.accountId);
    await reschedule.run(context.pool, {
      route: job.route,
      account_id: job.accountId,
      turn: job.turn,
      more: next.more,
      retry_evidence: next.retryEvidence,
      ...blockers,
    });
    return true;
  }

  context.addService(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: Promise<void>;
    const poll = () => {
      running = step()
        .catch(() => {
          console.error('commerce_erasure_retry');
          return false;
        })
        .then((active) => {
          if (!stopped) timer = setTimeout(poll, active ? 10 : 500);
        });
    };
    poll();
    return {
      async stop() {
        stopped = true;
        if (timer) clearTimeout(timer);
        await running;
      },
    };
  });
}
