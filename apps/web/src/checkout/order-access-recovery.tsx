import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { preparationDelays } from './use-preparation-read';
import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { readOrder, type CurrentEntitlement, type OrderPageData } from './order';
import { readBuyerEntitlementCurrent } from './entitlements';
import { orderAccess, type CurrentAccess } from './order-access';
import { sameCapturedBenefit } from './benefit';
import type { BuyerCurrentOrigin } from './buyer-current-origin';

type Props = {
  order: OrderPageData;
  locale: string;
  origin: BuyerCurrentOrigin;
  benefitOrigin: BuyerCurrentOrigin | null;
  enabled: boolean;
  setOrder: Dispatch<SetStateAction<OrderPageData>>;
};

// A payment transition permits one exact grant check. Only explicit preparation can
// extend it. Keep recorded totals, offers and reconciliation outside this read.
export function useSettledOrderAccess({
  order,
  locale,
  origin,
  benefitOrigin,
  enabled,
  setOrder,
}: Props): CurrentEntitlement {
  const buyer = origin.observed.subject;
  const id = order.entitlementId;
  const pending = order.entitlement.kind === 'checking';
  const admitted =
    enabled && origin.isCurrent() && benefitOrigin?.isCurrent() === true && benefitOrigin.observed.subject === buyer;
  const running = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (!pending || !admitted || !benefitOrigin) return;
    const stop = () => running.current?.abort();
    const releaseOrder = origin.onRetire(stop);
    const releaseAccess = benefitOrigin.onRetire(stop);
    return () => {
      releaseOrder();
      releaseAccess();
      stop();
    };
  }, [pending, admitted, origin, benefitOrigin, order]);

  useVisibleRead(order, pending && admitted ? 0 : null, () => void check());
  async function check() {
    if (!id || !buyer || !benefitOrigin?.isCurrent() || !origin.isCurrent()) return;
    const controller = new AbortController();
    running.current = controller;
    const current = () => !controller.signal.aborted && origin.isCurrent() && benefitOrigin.isCurrent();
    let access: CurrentAccess = { entitlement: { kind: 'unavailable' }, canUseBenefit: false };
    try {
      const token = origin.observed.csrfToken;
      for (let attempt = 0; attempt <= preparationDelays.length; attempt++) {
        const read = await readBuyerEntitlementCurrent({
          data: { id, locale, receipt: true },
          headers: { 'X-Receipt-Buyer': buyer, ...(token ? { 'X-CSRF-Token': token } : {}) },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
        });
        if (!current()) return;
        if (
          read.sessionSubject !== buyer ||
          read.requested.kind !== 'detail' ||
          read.requested.id !== id ||
          read.requested.locale !== locale
        )
          break;
        if (read.page.kind === 'ready') {
          access = orderAccess(order, read.page.data);
          break;
        }
        const delay = preparationDelays[attempt];
        if (read.page.kind !== 'preparing' || delay === undefined) break;
        await nextVisibleRead(controller.signal, delay);
        if (!current()) return;
      }
    } catch {
      // Keep the paid receipt and its explicit recovery when the grant could not be checked.
    }
    if (!current()) return;
    setOrder((latest) => {
      if (latest !== order || !current()) return latest;
      return { ...latest, ...access };
    });
  }
  return pending && !admitted ? { kind: 'refresh' } : order.entitlement;
}

function sameReceiptRead(fresh: OrderPageData, order: OrderPageData): boolean {
  return (
    fresh.id === order.id &&
    fresh.offerId === order.offerId &&
    fresh.settlement === 'paid' &&
    fresh.entitlementId === order.entitlementId &&
    order.entitlementId !== null &&
    order.benefit?.kind === 'mapped' &&
    sameCapturedBenefit(fresh.benefit, order.benefit) &&
    fresh.entitlement.kind === 'current'
  );
}

export function OrderAccessRecovery({ order, locale, origin, benefitOrigin, enabled, setOrder }: Props) {
  const [phase, setPhase] = useState<'ready' | 'pending' | 'failed'>('ready');
  const current = () => origin.isCurrent() && benefitOrigin?.isCurrent() === true;

  if (order.settlement !== 'paid' || order.entitlement.kind !== 'unavailable') return null;

  async function retry() {
    if (!enabled || !current() || phase === 'pending') return;
    setPhase('pending');
    try {
      const fresh = await readOrder({ data: { id: order.id, locale } });
      if (!current()) return;
      if (!sameReceiptRead(fresh, order)) {
        setPhase('failed');
        return;
      }
      setOrder((latest) => {
        if (
          !current() ||
          latest.settlement !== 'paid' ||
          latest.entitlement.kind !== 'unavailable' ||
          latest.id !== order.id ||
          latest.offerId !== order.offerId ||
          latest.entitlementId !== order.entitlementId ||
          !sameCapturedBenefit(latest.benefit, order.benefit!)
        )
          return latest;
        return {
          ...latest,
          entitlement: fresh.entitlement,
          canUseBenefit:
            fresh.entitlement.kind === 'current' &&
            fresh.entitlement.active &&
            fresh.canUseBenefit === true &&
            sameCapturedBenefit(fresh.benefit, latest.benefit!),
        };
      });
      setPhase(fresh.entitlement.kind === 'unavailable' ? 'failed' : 'ready');
    } catch {
      if (current()) setPhase('failed');
    }
  }

  return (
    <section className="space-y-2" aria-label={m.order_access_recovery_action()}>
      <Button
        variant="outline"
        className="ui-control w-full sm:w-auto"
        disabled={!enabled || !current() || phase === 'pending'}
        onClick={() => void retry()}
      >
        {m.order_access_recovery_action()}
      </Button>
      {phase === 'pending' ? <p role="status">{m.order_access_recovery_pending()}</p> : null}
      {phase === 'failed' ? <p role="status">{m.order_access_recovery_failed()}</p> : null}
    </section>
  );
}
