import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { PageHeading } from '../shell/page-heading';
import { m } from '../paraglide/messages.js';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';

export function BuyerLink({ href, back, children }: { href: string; back?: boolean; children: ReactNode }) {
  return (
    <a
      href={href}
      className={buttonVariants({
        variant: 'link',
        className: 'ui-control max-w-full justify-start gap-2 px-0! text-start whitespace-normal',
      })}
    >
      {back && <ArrowLeft aria-hidden="true" />}
      {children}
      {!back && <ArrowRight aria-hidden="true" />}
    </a>
  );
}

export function BuyerDirectory({
  list,
  history,
  locale,
  children,
}: {
  list: 'orders' | 'entitlements';
  history: PurchaseHistoryPosition;
  locale: string;
  children: ReactNode;
}) {
  const orders = list === 'orders';
  const id = `${list}-heading`;
  return (
    <section
      className="mx-auto w-full min-w-0 max-w-5xl text-foreground wrap-anywhere [&_[data-content-item-link]]:scroll-my-20 [&_[data-content-item-link]:focus]:outline-2 [&_[data-content-item-link]:focus]:outline-ring"
      aria-labelledby={id}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-6 border-b pb-3 sm:pb-5">
        <PageHeading id={id} tabIndex={-1}>
          {orders ? m.orders_heading() : m.entitlements_heading()}
        </PageHeading>
        <BuyerLink href={purchaseHistoryHref(locale, orders ? 'entitlements' : 'orders', history)}>
          {orders ? m.entitlements_heading() : m.entitlements_orders()}
        </BuyerLink>
      </header>
      {children}
    </section>
  );
}

/** Keep the next action first in the reading order even when the shell leaves room for two columns. */
export function BuyerRecord({
  id,
  back,
  heading,
  children,
  supporting,
  sources,
  history,
}: {
  id: string;
  back: ReactNode;
  heading: string;
  children: ReactNode;
  history?: ReactNode;
  supporting?: ReactNode;
  sources?: ReactNode;
}) {
  return (
    <article
      className="@container/buyer mx-auto w-full min-w-0 max-w-5xl wrap-anywhere text-foreground"
      aria-labelledby={id}
    >
      <header className="space-y-2 border-b pb-5">
        {back}
        <PageHeading id={id} tabIndex={-1}>
          {heading}
        </PageHeading>
      </header>
      <div className="grid min-w-0 items-start gap-6 pt-5 @min-[48rem]/buyer:grid-cols-[minmax(0,1.35fr)_minmax(19rem,1fr)] @min-[48rem]/buyer:gap-x-10 @min-[48rem]/buyer:pt-7">
        <div className="min-w-0 space-y-5">
          {children}
          {supporting}
        </div>
        {history && (
          <div className="min-w-0 space-y-4 border-t pt-5 @min-[48rem]/buyer:col-start-2 @min-[48rem]/buyer:row-start-1 @min-[48rem]/buyer:border-s @min-[48rem]/buyer:border-t-0 @min-[48rem]/buyer:ps-8 @min-[48rem]/buyer:pt-0">
            {history}
          </div>
        )}
      </div>
      {sources}
    </article>
  );
}
