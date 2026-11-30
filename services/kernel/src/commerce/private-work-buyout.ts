import { authorizeExposureGroup } from '../access/gates/admission.ts';
import { GrantDeniedError } from '../access/grant-commands.ts';
import { readNativeAccessTime } from '../access/native-time.ts';
import { authoritativeTimeValue, releaseOperationalTime, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Access, AccessContext, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readSubjectSummaries } from '../semantic/summaries.ts';
import type { Offer, Order } from './model.ts';
import { readOffer } from './store.ts';
import {
  decodeWorkBuyoutTerms,
  sameWorkBuyoutTerms,
  workBuyoutAcquisitionKey,
  type WorkBuyoutTerms,
} from './work-buyout.ts';

/** Trusted private installation. Each entry is the owner's explicit sale mandate for one programme and phase. */
export type PrivateWorkBuyout = Readonly<{
  routeKey: Uint8Array;
  programmes: readonly Readonly<{
    sellerAccountId: string;
    terms: WorkBuyoutTerms;
    /** Explicit private test terms for a credit-funded purchase with no separately due tax. */
    creditFundedNoSeparateTax?: true;
  }>[];
}>;

export function privateWorkBuyoutAuthority(pool: AccessContext['pool'], access: Access, config: PrivateWorkBuyout) {
  const routeKey = new Uint8Array(config.routeKey);
  const programmes = config.programmes.map(({ sellerAccountId, terms, creditFundedNoSeparateTax }) => {
    if (routeOf(sellerAccountId) === null) throw new TypeError('Invalid Work programme seller');
    return { sellerAccountId, terms: decodeWorkBuyoutTerms(terms), creditFundedNoSeparateTax };
  });
  async function admit(
    actor: Actor,
    group: 'selling' | 'purchases',
    clientAction: string,
    context: AccessContext & {
      time: AuthoritativeTime;
    },
  ) {
    if (
      !(await authorizeExposureGroup({
        access,
        actor,
        group,
        clientAction,
        context,
        at: authoritativeTimeValue(context.time),
      }))
    )
      throw new GrantDeniedError();
  }

  async function requireCurrent(terms: WorkBuyoutTerms, sellerAccountId: string, actor: Actor, deadline: number) {
    if (!programmes.some((p) => p.sellerAccountId === sellerAccountId && sameWorkBuyoutTerms(p.terms, terms)))
      throw new GrantDeniedError();
    const summary = (await readSubjectSummaries({ pool, routeKey, access, actor, deadline }, [terms.workId])).get(
      terms.workId,
    );
    if (!summary?.creativeWork || summary.id !== terms.workId) throw new GrantDeniedError();
    return terms;
  }

  function allowsCreditFunded(terms: WorkBuyoutTerms, sellerAccountId: string): boolean {
    return programmes.some(
      (p) =>
        p.creditFundedNoSeparateTax === true &&
        p.sellerAccountId === sellerAccountId &&
        sameWorkBuyoutTerms(p.terms, terms),
    );
  }

  // Prior consent survives a transition to complete. Release eligibility remains a separate current read.
  function captured(order: Order): Pick<Order, 'workBuyout'> {
    const terms = order.workBuyout;
    if (
      !terms ||
      !programmes.some(
        (p) =>
          p.sellerAccountId === order.creatorAccountId &&
          workBuyoutAcquisitionKey(p.terms) === workBuyoutAcquisitionKey(terms),
      )
    )
      return {};
    return { workBuyout: terms };
  }

  async function quote(actor: Actor, id: string, deadline: number): Promise<Offer & { workBuyout: WorkBuyoutTerms }> {
    const route = routeOf(id);
    if (route === null) throw new GrantDeniedError();
    const context = { pool, deadline };
    const time = await readNativeAccessTime(context);
    try {
      const readContext = { ...context, time };
      await admit(actor, 'purchases', 'offer:read', readContext);
      const resource = { route, id };
      const read = async () => {
        const evidence = await access.prepare?.(actor, 'offer:read', resource, readContext);
        return withBoundedReadConnection(pool, deadline, async (client) => {
          if (!(await access.authorize(client, actor, 'offer:read', resource, evidence, time))) return null;
          return readOffer(client, route, id);
        });
      };
      const offer = await read();
      if (!offer?.workBuyout || offer.state !== 'active') throw new GrantDeniedError();
      const terms = await requireCurrent(offer.workBuyout, offer.creatorAccountId, actor, deadline);
      const current = await read();
      if (current?.state !== 'active' || current.revision !== offer.revision) throw new GrantDeniedError();
      return { ...offer, workBuyout: terms };
    } finally {
      releaseOperationalTime(time);
    }
  }

  return { admit, requireCurrent, allowsCreditFunded, captured, quote };
}
