import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { identifierPreview, identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, Clock3, LockKeyhole, Package, Search, Tag } from 'lucide-react';
import { type ReactNode, useContext, useEffect, useId, useRef, useState } from 'react';
import { ResourceIdentifier } from '../resource-identifier';
import { Exposure } from '../kernel/exposure';
import { ItemIdentity } from './item-identity';
import { m } from '../paraglide/messages.js';
import { economyHref, type InventorySearch } from './address';
import { formatEconomyAmount } from './amount';
import { EconomyDirectory, EconomyTime, EconomyLink, EconomyNotice, EconomyPreviewContext, PageMoves } from './frame';
import type { EconomyAdmission, InventoryViewData } from './native';

export type HeldItem = Extract<InventoryViewData['items'], { kind: 'ready' }>['value']['items'][number];
type Quantity = Extract<InventoryViewData['balances'], { kind: 'ready' }>['value']['balances'][number];
type View = {
  data: InventoryViewData;
  search: InventorySearch;
  locale: string;
  admission: EconomyAdmission;
  retry: () => void;
  canSubmit: boolean;
};

export function inventoryName(item: HeldItem) {
  return item.release ? `${item.release.packageId} · ${item.release.releaseId}` : item.definitionId;
}

function state(item: HeldItem) {
  if (item.listingId) return 'listed';
  if (item.reserved) return 'reserved';
  return item.marketable ? 'available' : 'bound';
}
const states = {
  listed: [Tag, m.economy_inventory_listed],
  reserved: [Clock3, m.economy_inventory_reserved],
  available: [Package, m.economy_inventory_available],
  bound: [LockKeyhole, m.economy_inventory_bound],
} as const;

/** Compare against the complete admitted page, even when only one match remains. */
export function InventoryCopies({
  items,
  locale,
  chooser = false,
  actions,
}: {
  items: readonly HeldItem[];
  locale: string;
  chooser?: boolean;
  actions: (item: HeldItem, peers: readonly string[]) => ReactNode;
}) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const target = useRef<HTMLLIElement>(null);
  const preview = useContext(EconomyPreviewContext);
  const [returned, setReturned] = useState(chooser ? preview?.value : undefined);
  const [query, setQuery] = useState<string | null>(null);
  const exact = items.length === 1 && !!items[0]?.transfers;
  const inspecting = !exact && query !== null;
  const needle = inspecting ? query.trim().toLowerCase() : null;
  const peers = identityPeers(
    items,
    (row) => row.itemId,
    (row) => [inventoryName(row) === row.itemId ? null : inventoryName(row)],
  );
  const matches = items.filter(
    (row) =>
      !needle ||
      inventoryName(row).toLowerCase().includes(needle) ||
      row.itemId.toLowerCase().includes(needle) ||
      shortenIdentifier(row.itemId, peers.get(row.itemId)).toLowerCase().includes(needle),
  );

  useEffect(() => {
    const row = target.current;
    if (!row || !returned) return;
    // The route first restores its section heading on a fresh Market read.
    const frame = requestAnimationFrame(() => {
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'center', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [returned]);

  function reveal(item: HeldItem) {
    setQuery(null);
    setReturned(item.itemId);
  }

  function close() {
    setQuery(null);
    opener.current?.focus();
  }

  return (
    <>
      {!exact && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 pt-1 text-sm">
          <Button
            type="button"
            className="ui-control-sm"
            variant="ghost"
            size="sm"
            ref={opener}
            aria-expanded={inspecting}
            aria-controls={id + '-list'}
            onClick={() => {
              if (inspecting) close();
              else {
                setReturned(undefined);
                setQuery('');
              }
            }}
          >
            {inspecting ? <ArrowLeft aria-hidden className="rtl:rotate-180" /> : <Search aria-hidden />}
            {inspecting ? m.economy_back() : m.economy_inventory_compare()}
          </Button>
          <span role="status" className="text-muted-foreground">
            {inspecting &&
              (matches.length
                ? m.favorites_filter_count({ shown: matches.length, total: items.length })
                : m.paths_no_matches())}
          </span>
        </div>
      )}
      {inspecting && (
        <div className="grid gap-1.5 py-2">
          <FieldLabel htmlFor={id}>{m.rw_collections_find()}</FieldLabel>
          <Input
            id={id}
            autoFocus
            type="search"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            maxLength={144}
            aria-controls={id + '-list'}
            placeholder={m.economy_inventory_query()}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Escape') {
                event.preventDefault();
                close();
              } else if (event.key === 'Enter' && matches.length === 1) {
                event.preventDefault();
                reveal(matches[0]!);
              }
            }}
          />
        </div>
      )}
      <ul
        key={inspecting ? 'compare' : 'copies'}
        id={id + '-list'}
        className={chooser ? '-mx-2 max-h-80 divide-y overflow-y-auto' : '-mx-2 divide-y'}
      >
        {matches.map((item) => {
          const group = peers.get(item.itemId) ?? [item.itemId];
          const [Icon, status] = states[state(item)];
          const itemName = inventoryName(item);
          const current = item.itemId === returned;
          return (
            <li
              key={item.itemId}
              ref={current ? target : undefined}
              tabIndex={current ? -1 : undefined}
              className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3 focus:rounded-lg focus:bg-accent focus:outline-2 focus:-outline-offset-2 focus:outline-ring"
            >
              <div className="min-w-0 flex-1 basis-40">
                <h3 className="flex min-h-6 flex-wrap items-center gap-x-2 font-semibold">
                  {inspecting || exact ? (
                    <>
                      {itemName !== item.itemId && <bdi>{itemName}</bdi>}
                      <ResourceIdentifier full value={item.itemId} label={m.economy_auction_item()} locale={locale} />
                    </>
                  ) : (
                    <ItemIdentity
                      item={{ itemName, itemId: item.itemId }}
                      peers={current && group.length === 1 ? undefined : group}
                      locale={locale}
                    />
                  )}
                </h3>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  {status()}
                </p>
                {item.transfers && (
                  <div className="space-y-1 pt-1 text-sm">
                    <p>
                      {m.economy_auction_generation()} · {item.generation}
                    </p>
                    {!!item.transfers.length && (
                      <>
                        <p className="font-medium">{m.economy_inventory_recent()}</p>
                        <ul>
                          {item.transfers.map((transfer) => {
                            const time = new Date(Number(transfer.decidedAt));
                            return (
                              <li key={transfer.generation}>
                                {transfer.received ? m.economy_inventory_received() : m.economy_inventory_sent()} ·{' '}
                                {m.economy_auction_generation()} {transfer.generation}
                                {Number.isFinite(time.getTime()) && (
                                  <>
                                    {' '}
                                    · <EconomyTime locale={locale} time={time.toISOString()} />
                                  </>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                  </div>
                )}
              </div>
              {inspecting ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="ui-control-sm"
                  onClick={() => reveal(item)}
                >
                  {m.library_subject_show_in_list()}
                  <span className="sr-only"> {item.itemId}</span>
                </Button>
              ) : (
                actions(item, group)
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ItemActions({
  item,
  peers,
  cursor,
  admission,
  locale,
  canSubmit,
}: Pick<View, 'admission' | 'locale' | 'canSubmit'> & {
  item: HeldItem;
  peers: readonly string[];
  cursor?: string | undefined;
}) {
  const listed = item.listingId !== null;
  const available = item.marketable && !item.reserved && !listed;
  const name = inventoryName(item);
  const preview = identifierPreview(item.itemId, peers);
  const short = preview.text;
  const target = name === item.itemId ? short : peers.length > 1 ? `${name} · ${short}` : name;
  const market = (panel: 'items' | 'auctions') =>
    economyHref(locale, {
      kind: 'market',
      search: { panel, item: item.itemId, ...(cursor ? { copies: cursor } : {}) },
    }) + '#market-sell';
  const sale = admission.items && admission.readOwnedItem && (listed || (available && canSubmit && admission.listItem));
  const auction =
    canSubmit &&
    available &&
    admission.auctions &&
    admission.readOwnedItem &&
    admission.readAuctionOptions &&
    admission.listAuction;
  if (!sale && !auction) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 text-sm">
      {sale && (
        <EconomyLink
          preview={preview}
          className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm' })}
          href={market('items')}
        >
          {listed ? m.economy_inventory_listing() : m.economy_list_item()}
          <span className="sr-only"> {target}</span>
        </EconomyLink>
      )}
      {auction && (
        <EconomyLink href={market('auctions')} preview={preview}>
          {m.economy_inventory_auction()}
          <span className="sr-only"> {target}</span>
        </EconomyLink>
      )}
    </div>
  );
}

function QuantityRow({ row, locale, wallet }: { row: Quantity; locale: string; wallet: boolean }) {
  const name = <bdi>{row.asset.id}</bdi>;
  const amount = (value: string) => formatEconomyAmount(locale, value, row.asset.scale);
  return (
    <li className="min-w-0 space-y-2 py-3">
      <h3 className="font-semibold">
        {wallet ? (
          <EconomyLink
            href={economyHref(locale, { kind: 'wallet', search: { asset: row.asset.id } }) + '#wallet-statement'}
          >
            {name}
          </EconomyLink>
        ) : (
          name
        )}
      </h3>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm tabular-nums [&_dt]:text-muted-foreground [&>div]:min-w-20">
        <div>
          <dt>{m.economy_inventory_free()}</dt>
          <dd className="font-semibold">{amount(row.available)}</dd>
        </div>
        <div>
          <dt>{m.economy_inventory_held()}</dt>
          <dd>{amount(row.held)}</dd>
        </div>
        {row.restricted !== '0' && (
          <div>
            <dt>{m.economy_inventory_restricted()}</dt>
            <dd>{amount(row.restricted)}</dd>
          </div>
        )}
        <div>
          <dt>{m.economy_inventory_total()}</dt>
          <dd>{amount(row.posted)}</dd>
        </div>
      </dl>
    </li>
  );
}

export function InventoryView({ data, search, locale, admission, retry, canSubmit }: View) {
  const lookup = useId();
  const directoryHref =
    economyHref(locale, { kind: 'inventory', search: search.balances ? { balances: search.balances } : {} }) +
    '#inventory-items';
  function directory(name: 'items' | 'balances', title: string, rows: ReactNode) {
    const result = data[name];
    if (!result) return null;
    const { [name]: cursor, ...first } = search;
    const next = result.kind === 'ready' && result.value.next;
    const id = 'inventory-' + name;
    const jump =
      name === 'items' && data.balances
        ? 'inventory-balances'
        : name === 'balances' && data.items
          ? 'inventory-items'
          : null;
    return (
      <EconomyDirectory
        id={id}
        title={title}
        actions={
          <div className="flex min-h-12 flex-wrap items-center gap-x-5 text-sm">
            {jump && (
              <div className="@4xl/inventory:hidden">
                <EconomyLink href={'#' + jump}>
                  {name === 'items' ? m.economy_inventory_balances() : m.economy_inventory_items()}
                </EconomyLink>
              </div>
            )}
            <PageMoves
              locale={locale}
              section={{ id, title }}
              first={cursor ? { kind: 'inventory', search: first } : undefined}
              next={next ? { kind: 'inventory', search: { ...first, [name]: next } } : undefined}
            />
          </div>
        }
      >
        {result.kind === 'ready' ? (
          rows
        ) : (
          <div className="py-4">
            <EconomyNotice
              kind={result.kind}
              retry={retry}
              message={result.kind === 'unavailable' ? m.economy_inventory_unavailable() : undefined}
            />
          </div>
        )}
      </EconomyDirectory>
    );
  }

  const items = data.items?.kind === 'ready' && data.items.value.items;
  const balances = data.balances?.kind === 'ready' && data.balances.value.balances;
  return (
    <>
      <div
        className={
          data.items && data.balances
            ? '@container/inventory grid min-w-0 items-start gap-8 @4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'
            : 'min-w-0'
        }
      >
        {directory(
          'items',
          m.economy_inventory_items(),
          <>
            <form
              className="flex flex-wrap items-end gap-2 py-2"
              method="get"
              action={economyHref(locale, { kind: 'inventory', search: {} }) + '#inventory-items'}
            >
              {search.balances && <input type="hidden" name="balances" value={search.balances} />}
              <div className="flex-auto min-w-0 space-y-1">
                <FieldLabel htmlFor={lookup}>{m.economy_owned_item_id()}</FieldLabel>
                <Input
                  key={search.item}
                  id={lookup}
                  name="item"
                  type="search"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={64}
                  pattern={'[A-Za-z0-9][A-Za-z0-9._:\\-]*'}
                  defaultValue={search.item ?? ''}
                />
              </div>
              <Button type="submit" size="sm" className="ui-control-sm" variant="outline">
                {m.search_submit()}
              </Button>
            </form>
            {search.item && <EconomyLink href={directoryHref}>{m.refinement_clear()}</EconomyLink>}
            {items && items.length ? (
              <InventoryCopies
                items={items}
                locale={locale}
                actions={(item, peers) => (
                  <ItemActions
                    item={item}
                    peers={peers}
                    cursor={search.items}
                    locale={locale}
                    admission={admission}
                    canSubmit={canSubmit}
                  />
                )}
              />
            ) : (
              <p role="status" className="py-4 text-muted-foreground">
                {search.item ? m.economy_inventory_missing() : m.economy_inventory_no_items()}
              </p>
            )}
          </>,
        )}
        {directory(
          'balances',
          m.economy_inventory_balances(),
          balances && balances.length ? (
            <ul className="divide-y">
              {balances.map((row) => (
                <QuantityRow key={row.asset.id} row={row} locale={locale} wallet={admission.wallet} />
              ))}
            </ul>
          ) : (
            <p className="py-4 text-muted-foreground">{m.economy_inventory_no_balances()}</p>
          ),
        )}
      </div>
      <Exposure operation="copy.list">
        <div className="text-sm">
          <EconomyLink href={`/${locale}/library/copies`}>{m.economy_inventory_library()}</EconomyLink>
        </div>
      </Exposure>
    </>
  );
}
