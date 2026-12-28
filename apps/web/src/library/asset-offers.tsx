import { QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { useContext, useId, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { economyHref } from '../economy/address';
import { formatEconomyAmount } from '../economy/amount';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { m } from '../paraglide/messages.js';
import { libraryOffers } from '@rezics/client';

type OfferSource = { locale: string } & (
  | { subjects: readonly string[]; credential: string }
  | { subjects: null; credential?: undefined }
);
export function AssetOffers(props: OfferSource) {
  return useContext(QueryClientContext) ? <CurrentOffers {...props} /> : null;
}

function CurrentOffers({ locale, subjects, credential }: OfferSource) {
  const session = useSession();
  const observation = browserObservation(useQueryClient());
  const current = useSyncExternalStore(observation.subscribe, observation.getSnapshot, observation.getServerSnapshot);
  const identity =
    current.state === 'signed-in' && current.observation.subject === session.subject ? current.observation : null;
  if (
    session.state !== 'signed-in' ||
    !session.csrfToken ||
    !identity ||
    (subjects && (!subjects.length || session.csrfToken !== credential))
  )
    return null;
  return (
    <Offers
      key={JSON.stringify([identity.id, subjects, locale])}
      subject={identity.subject}
      csrf={session.csrfToken}
      locale={locale}
      subjects={subjects}
    />
  );
}

function Offers({
  locale,
  subjects,
  subject,
  csrf,
}: {
  locale: string;
  subjects: readonly string[] | null;
  subject: string;
  csrf: string;
}) {
  const visit = useId();
  const [expanded, setExpanded] = useState(false);
  const admission = useQuery({
    queryKey: ['asset-library-discovery', subject, locale, visit],
    queryFn: async ({ signal }) => {
      const { readEconomyMenu } = await import('../economy/server');
      const entries = await readEconomyMenu({ data: { subject, locale, shopOnly: true }, signal });
      return entries?.some((entry) => entry.kind === 'wallet') ?? false;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const active = admission.isSuccess && !admission.isFetching && admission.data === true;
  const query = useQuery({
    queryKey: ['asset-library-offers', subject, locale, visit, subjects],
    enabled: active && expanded,
    queryFn: async ({ signal }) => {
      const { accessAssetShop } = await import('../economy/server');
      const result = await accessAssetShop({
        data: { subject, locale, request: { kind: 'page', seller: false } },
        headers: { 'X-CSRF-Token': csrf },
        signal,
      });
      if (result.kind !== 'page') throw new Error('Unavailable shop');
      const now = new Date().toISOString();
      return { asset: result.page.assetId, rows: libraryOffers(result.page.offers, subjects, now), now };
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    refetchInterval: expanded && subjects ? 60_000 : false,
  });
  if (!active) return null;
  const offerPage = query.isSuccess && query.fetchStatus === 'idle' ? query.data : null;
  const title = subjects ? m.library_asset_offers() : m.library_asset_licenses();
  return (
    <details
      className="min-w-0 space-y-3 border-y py-3"
      open={expanded}
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary className="cursor-pointer text-sm font-medium">{title}</summary>
      {expanded && (
        <div className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <a
              className="text-primary hover:underline"
              href={economyHref(locale, { kind: 'wallet', search: {} }) + '#wallet-shop'}
            >
              {m.economy_wallet()}
            </a>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {m.economy_refresh()}
            </Button>
            {offerPage && (
              <time dateTime={offerPage.now} className="text-muted-foreground">
                {new Date(offerPage.now).toLocaleString(locale)}
              </time>
            )}
          </div>
          {offerPage ? (
            <>
              {subjects && <p className="text-muted-foreground">{m.library_asset_pricing()}</p>}
              {!offerPage.rows.length ? (
                <p role="status">{m.library_asset_no_offers()}</p>
              ) : (
                <ul className="divide-y">
                  {offerPage.rows.map((row) => (
                    <li key={row.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-2 py-3">
                      <a
                        className="font-medium wrap-anywhere text-primary hover:underline"
                        href={
                          economyHref(locale, { kind: 'wallet', search: { shopSubject: row.subject } }) + '#wallet-shop'
                        }
                      >
                        <bdi>{row.title}</bdi> · <bdi>{row.version}</bdi>
                      </a>
                      <bdi>{row.license}</bdi>
                      {row.owned ? (
                        <span>{m.economy_shop_owned()}</span>
                      ) : (
                        <span className="ms-auto tabular-nums">
                          {row.reduced && (
                            <>
                              <s>{formatEconomyAmount(locale, row.price)}</s>{' '}
                            </>
                          )}
                          <strong>
                            {formatEconomyAmount(locale, row.reduced ?? row.price)} {offerPage.asset}
                          </strong>
                          {row.end && (
                            <> · {m.library_asset_sale_until({ end: new Date(row.end).toLocaleString(locale) })}</>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p role="status">{query.isError ? m.economy_unavailable() : m.economy_loading()}</p>
          )}
        </div>
      )}
    </details>
  );
}
