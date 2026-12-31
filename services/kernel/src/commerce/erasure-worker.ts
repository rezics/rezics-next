import type { PoolClient } from 'pg';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import claim from './erasure-claim.sql';
import admission from './erasure-admission.sql';
import reschedule from './erasure-reschedule.sql';

type Next = { more: boolean; retryEvidence: boolean };

const tombstone = 'com.rezics.access.account-tombstoned.v1';

async function admitCommerceErasure(tx: Pick<PoolClient, 'query'>, event: CloudEvent) {
  const id = event.subject;
  const route = id && routeOf(id);
  if (
    event.type !== tombstone ||
    !id ||
    typeof route !== 'number' ||
    !event.data ||
    typeof event.data !== 'object' ||
    !('accountId' in event.data) ||
    event.data.accountId !== id ||
    !/^\d{19}$/.test(event.sequence)
  )
    throw new TypeError('Invalid Commerce erasure subject');
  const epoch = Number(event.source.split('.').at(-1));
  if (!Number.isSafeInteger(epoch) || epoch < 1 || event.source !== `urn:rezics:log:${partitionOf(route)}.${epoch}`)
    throw new TypeError('Invalid Commerce erasure event origin');
  const proof = await admission.run(tx, { route, account_id: id, event_id: event.id, position: event.sequence, epoch });
  if (!proof?.valid) throw new Error('Commerce erasure requires the original native tombstone and receipt');
}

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
      types: [tombstone],
      admit: admitCommerceErasure,
      run: (event) => admitCommerceErasure(context.pool, event),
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
