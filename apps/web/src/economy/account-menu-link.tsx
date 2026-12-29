import { Gift, Package, Store, Wallet } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { ShellPathLink } from '../shell/path-link';
import { economyHref } from './address';
import { useDestinations } from './menu-destinations';

/** Mounted only in an open, signed-in account menu. */
export function EconomyAccountMenuLink({ className }: { className: string }) {
  const { destinations, pending, locale } = useDestinations();
  const entries = {
    giveaways: [Gift, m.giveaway_title],
    inventory: [Package, m.economy_inventory],
    wallet: [Wallet, m.economy_wallet],
    market: [Store, m.economy_market],
  } as const;
  return (
    <div className="contents" data-economy-account-entry aria-busy={pending}>
      {destinations?.map((destination) => {
        const [Icon, label] = entries[destination.kind];
        return (
          <ShellPathLink
            key={destination.kind}
            path={`/economy/${destination.kind}`}
            search={destination.search}
            href={economyHref(locale, destination)}
            className={className}
            aria-disabled={pending || undefined}
            onClick={(event) => {
              if (pending) event.preventDefault();
            }}
          >
            <Icon aria-hidden="true" />
            {label()}
          </ShellPathLink>
        );
      })}
    </div>
  );
}
