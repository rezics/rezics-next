import { usePreparationRead } from './use-preparation-read';
import { useBuyerHistoryFocus, useBuyerHistoryNavigation, type BuyerHistoryNavigation } from './buyer-history-visit';
import type { PurchaseHistoryPosition } from './purchase-return';
import { createPurchaseReaderOrigin } from './purchase-return';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useState, type ComponentType, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { personalRead } from '../kernel/query';
import { readBuyerEntitlementCurrent, readBuyerEntitlementsCurrent } from './entitlements';
import type {
  BuyerEntitlementCurrentRead,
  BuyerEntitlementPage,
  BuyerEntitlementsCurrentRead,
  BuyerEntitlementsPage,
  EntitlementsAddress,
} from './entitlement-read';
import { EntitlementPage } from './entitlement-page';
import { EntitlementsPage } from './entitlements-page';
import { useBuyerCurrentOrigin, type BuyerCurrentOrigin } from './buyer-current-origin';

type Page = BuyerEntitlementsPage | BuyerEntitlementPage;
type PageProps<T> = {
  page: T;
  locale: string;
  retry?: () => void;
  preparing?: boolean;
  navigation?: BuyerHistoryNavigation | undefined;
  history?: PurchaseHistoryPosition | undefined;
  viewerId?: string;
  onOpenReader?: (editionId: string, href: string) => boolean;
};
type CurrentProps<T extends Page> = {
  initial: BuyerEntitlementsCurrentRead<T>;
  history?: PurchaseHistoryPosition | undefined;
  address: EntitlementsAddress;
  read: (
    address: EntitlementsAddress,
    subject: string,
    signal: AbortSignal,
  ) => Promise<BuyerEntitlementsCurrentRead<T>>;
  Presentation: ComponentType<PageProps<T>>;
};
type Outcome<T> = { kind: 'accepted'; value: BuyerEntitlementsCurrentRead<T> } | { kind: 'failed' };

function sameEntitlementsAddress(a: EntitlementsAddress, b: EntitlementsAddress): boolean {
  return (
    a.locale === b.locale &&
    (a.kind === 'list' && b.kind === 'list'
      ? a.cursor === b.cursor
      : a.kind === 'detail' && b.kind === 'detail' && a.id === b.id)
  );
}

function matches<T>(value: BuyerEntitlementsCurrentRead<T>, subject: string, address: EntitlementsAddress) {
  return value.sessionSubject === subject && sameEntitlementsAddress(value.requested, address);
}

async function readList(address: EntitlementsAddress, subject: string, signal: AbortSignal) {
  if (address.kind !== 'list') throw new Error('Expected entitlement list address');
  return readBuyerEntitlementsCurrent({
    headers: { 'X-Receipt-Buyer': subject },
    signal,
    data: { locale: address.locale, ...(address.cursor ? { cursor: address.cursor } : {}) },
  });
}

async function readDetail(address: EntitlementsAddress, subject: string, signal: AbortSignal) {
  if (address.kind !== 'detail') throw new Error('Expected entitlement detail address');
  return readBuyerEntitlementCurrent({
    data: { locale: address.locale, id: address.id },
    headers: { 'X-Receipt-Buyer': subject },
    signal,
  });
}

export function EntitlementsCurrent({
  initial,
  locale,
  cursor,
  history,
}: {
  initial: BuyerEntitlementsCurrentRead;
  locale: string;
  cursor?: string | undefined;
  history?: PurchaseHistoryPosition | undefined;
}) {
  return (
    <EntitlementsBoundary
      initial={initial}
      address={{ kind: 'list', locale, cursor: cursor || null }}
      history={{ ...history, entitlementsCursor: cursor || undefined }}
      read={readList}
      Presentation={EntitlementsPage}
    />
  );
}

export function EntitlementCurrent({
  initial,
  locale,
  id,
  history,
}: {
  initial: BuyerEntitlementCurrentRead;
  locale: string;
  id: string;
  history?: PurchaseHistoryPosition | undefined;
}) {
  return (
    <EntitlementsBoundary
      initial={initial}
      address={{ kind: 'detail', locale, id }}
      history={history}
      read={readDetail}
      Presentation={EntitlementPage}
    />
  );
}

/** Observed cache replacement and render-time address replacement permanently retire private work. */
function EntitlementsBoundary<T extends Page>(props: CurrentProps<T>) {
  const { initial, address, Presentation } = props;
  const session = useBuyerCurrentOrigin('entitlement.get', JSON.stringify(address));
  const { hydrated, origin } = session;
  const subject = hydrated ? (session.state === 'signed-in' ? session.subject : null) : initial.sessionSubject;
  const admitted = hydrated ? session.admitted : !!initial.sessionSubject;
  const retrySession = useCallback(() => {
    if (origin.isObserved() && hydrated) window.location.reload();
  }, [origin, hydrated]);
  if (!subject || !admitted) {
    const kind =
      hydrated && session.state === 'unavailable'
        ? 'unavailable'
        : hydrated && (session.state === 'unknown' || (session.state === 'signed-in' && !subject))
          ? 'preparing'
          : 'denied';
    return <Presentation page={{ kind } as T} locale={address.locale} retry={retrySession} history={props.history} />;
  }
  return (
    <EntitlementsRead
      key={session.generation}
      {...props}
      subject={subject}
      hydrated={hydrated}
      seed={session.seed}
      origin={origin}
    />
  );
}

function EntitlementsRead<T extends Page>({
  initial,
  address,
  read,
  Presentation,
  subject,
  hydrated,
  seed,
  origin,
  history,
}: CurrentProps<T> & { subject: string; hydrated: boolean; seed: boolean; origin: BuyerCurrentOrigin }) {
  const navigation = useBuyerHistoryNavigation(
    'entitlements',
    address.kind === 'list' ? address.cursor : null,
    address.locale,
    origin,
  );
  const [lifetime] = useState(() => crypto.randomUUID());
  const router = useRouter();
  const onOpenReader = useCallback(
    (editionId: string, href: string) => {
      if (address.kind !== 'detail' || !origin.isCurrent()) return false;
      const purchaseOrigin = createPurchaseReaderOrigin({
        kind: 'entitlement',
        recordId: address.id,
        editionId,
        locale: address.locale,
        history,
        viewer: {
          current: origin.isCurrent(),
          subject: origin.observed.subject,
          readId: origin.observed.readId,
        },
      });
      if (!purchaseOrigin) return false;
      void router.navigate({ href, state: { purchaseOrigin } as never });
      return true;
    },
    [address, history, origin, router],
  );
  const [initialData] = useState<Outcome<T> | undefined>(() =>
    seed && matches(initial, subject, address) ? { kind: 'accepted', value: initial } : undefined,
  );
  const query = useQuery<Outcome<T> | null>({
    ...personalRead,
    queryKey: ['buyer-entitlements-current', subject, true, address.kind, address, lifetime],
    enabled: hydrated && personalRead.enabled,
    queryFn: async ({ signal }) => {
      if (!origin.isCurrent()) return null;
      try {
        const value = await read(address, subject, AbortSignal.any([signal, AbortSignal.timeout(15_000)]));
        if (signal.aborted) return null;
        if (!origin.isCurrent() || !matches(value, subject, address)) {
          navigation.failed();
          return null;
        }
        if (address.kind === 'list') {
          if (value.page.kind === 'ready') navigation.ready();
          else if (value.page.kind !== 'preparing') navigation.failed();
        }
        return { kind: 'accepted', value };
      } catch {
        if (signal.aborted) return null;
        navigation.failed();
        return origin.isCurrent() ? { kind: 'failed' } : null;
      }
    },
    ...(initialData ? { initialData } : {}),
    // Hydration enables the previously disabled browser query. Only this lifetime's
    // ready loader result or explicitly scheduled preparation may suppress a duplicate read.
    staleTime: (query) =>
      query.state.dataUpdateCount === 0 &&
      initialData?.kind === 'accepted' &&
      (initialData.value.page.kind === 'ready' || initialData.value.page.kind === 'preparing')
        ? Infinity
        : personalRead.staleTime,
    refetchOnMount: !initialData,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const [display, setDisplay] = useState(() => ({
    observed: initialData as Outcome<T> | undefined,
    page: initialData?.kind === 'accepted' ? initialData.value.page : ({ kind: 'preparing' } as T),
  }));
  // Mismatched results are ignored, including their completion state. Only this lifetime's
  // accepted responses or actual transport failures can replace its current presentation.
  if ((!hydrated || origin.isCurrent()) && query.data && query.data !== display.observed) {
    setDisplay({
      observed: query.data,
      page: query.data.kind === 'accepted' ? query.data.value.page : ({ kind: 'unavailable' } as T),
    });
  }
  const following = usePreparationRead(
    hydrated && origin.isCurrent() && query.data?.kind === 'accepted' && query.data.value.page.kind === 'preparing',
    query.fetchStatus !== 'idle',
    () => {
      if (origin.isCurrent()) void query.refetch({ cancelRefetch: false });
    },
  );
  useBuyerHistoryFocus(
    navigation,
    address.kind === 'list' && display.page.kind === 'ready' && !query.isFetching,
    !query.isFetching && display.page.kind !== 'ready' && display.page.kind !== 'preparing',
  );
  const retry = useCallback(
    (event?: MouseEvent<HTMLElement>) => {
      if (event && address.kind === 'list') navigation.retry(event);
      if (origin.isCurrent()) void query.refetch();
    },
    [origin, query.refetch, address.kind, navigation],
  );
  return (
    <Presentation
      page={hydrated && !origin.isCurrent() ? ({ kind: 'preparing' } as T) : display.page}
      locale={address.locale}
      retry={retry}
      preparing={following || query.isPending || (!hydrated && display.page.kind === 'preparing')}
      history={history}
      navigation={address.kind === 'list' ? navigation.controls : undefined}
      {...(address.kind === 'detail' ? { onOpenReader, viewerId: subject } : {})}
    />
  );
}
