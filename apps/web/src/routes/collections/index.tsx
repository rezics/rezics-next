import {
  readPublicCollectionDiscovery,
  renderPublicCollection,
  type PublicCollectionDiscoveryState,
} from '../../search/public-collection-directory';
import {
  parsePublicCollectionDirectoryAddress,
  publicCollectionDirectoryHref,
  type PublicCollectionDirectoryAddress,
} from '../../search/contracts/collection-directory';
import { type MouseEvent, useLayoutEffect, useMemo, useRef } from 'react';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { searchPageHref } from '../../search/search-address';
import { publicCollectionKind } from '../../library/public-collection-discovery/request';
import { pageHead, productHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { ReadingPlanPage, SeriesReviewPage, planCopy } from '../../library/reading-plan';
import { FicPage } from '../../library/fic';
import { ficAddress, type FicStart } from '../../library/fic/address';
import { ListsStart } from '../../library/collections/collection-lists-start';
import { PublicCollectionDiscoveryPage } from './-discovery-page';
import { publicCollectionDiscoveryQueryOptions } from '../../library/public-collection-discovery/query';
import {
  collectionWindowHref,
  publicCollectionWindowVisit,
  type Coordinate,
  type Movement,
} from '../../library/public-collection-discovery/window-navigation';

type CollectionRouteSearch = PublicCollectionDirectoryAddress &
  FicStart & {
    view?: 'plan' | 'fic' | 'series';
    invalidCursor?: true;
    invalidSelection?: true;
  };

function validateCollectionSearch(search: Record<string, unknown>): CollectionRouteSearch {
  if (search.view === 'fic') return ficAddress(search) ?? { invalidSelection: true };
  if (search.view === 'series')
    return Object.keys(search).length === 1 ? { view: 'series' } : { invalidSelection: true };
  const parsed = parsePublicCollectionDirectoryAddress(search);
  if (parsed.state === 'invalid')
    return parsed.field === 'cursor' ? { invalidCursor: true } : { invalidSelection: true };
  return search.view === 'plan' && Object.keys(search).length === 1 ? { view: 'plan' } : parsed.address;
}

export const Route = createFileRoute('/collections/')({
  // Keep the Lists frame while the current reader changes a selector. Fic retires the previous Post itself.
  staticData: { publicCache: true, readingWindowSearch: /^(post|realm|character|subject|task)$/ },
  validateSearch: validateCollectionSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, context }) => {
    if (deps.view || deps.invalidCursor || deps.invalidSelection) return undefined;
    const locale = getLocale();
    return context.queryClient.ensureQueryData(
      publicCollectionDiscoveryQueryOptions(locale, deps, readPublicCollectionDiscovery),
    );
  },
  head: ({ match }) =>
    match.search.view === 'fic'
      ? pageHead({ title: 'REZICS Fic', robots: 'noindex, nofollow' }, pageHeadContext(match.pathname))
      : match.search.view === 'series'
        ? pageHead({ title: m.series_review_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname))
        : match.search.view === 'plan'
          ? pageHead(
              { title: planCopy[getLocale()].plan, robots: 'noindex, nofollow' },
              pageHeadContext(match.pathname),
            )
          : productHead('lists', pageHeadContext(match.pathname), { description: m.collection_discovery_intro() }),
  component: () => {
    const search = Route.useSearch();
    if (search.view === 'fic') return <FicPage />;
    if (search.view === 'series') return <SeriesReviewPage />;
    return search.view === 'plan' ? <ReadingPlanPage /> : <Directory />;
  },
});

function Directory() {
  const address = Route.useSearch();
  const locale = getLocale();
  const router = useRouter();
  // The directory's ordered selection cannot be combined with text. Start a separate all-Collections visit.
  useRegisterHeaderSearchPreset(
    useMemo(
      () => ({
        list: {
          scopeLabel: m.settings_public_collections(),
          label: m.collection_discovery_search(),
          placeholder: m.collection_discovery_search_all(),
          query: '',
          onSubmit(q: string) {
            if (q)
              void router.navigate({
                href: searchPageHref(locale, new URLSearchParams({ q, kinds: publicCollectionKind })),
              });
          },
        },
      }),
      [locale, router],
    ),
  );
  const queryClient = useQueryClient();
  const visit = publicCollectionWindowVisit(queryClient, router);
  const heading = useRef<HTMLHeadingElement>(null);
  const retrying = useRef(false);
  const invalidCursor = address.invalidCursor === true;
  const invalidSelection = address.invalidSelection === true;
  const selection = {
    ...(address.presentationKind === undefined ? {} : { presentationKind: address.presentationKind }),
    ...(address.curator === undefined ? {} : { curator: address.curator }),
    ...(address.subject === undefined ? {} : { subject: address.subject }),
    ...(address.order === undefined ? {} : { order: address.order }),
  };
  const query = useQuery({
    ...publicCollectionDiscoveryQueryOptions(
      locale,
      {
        ...selection,
        ...(address.cursor === undefined ? {} : { cursor: address.cursor }),
      },
      readPublicCollectionDiscovery,
    ),
    enabled: !invalidCursor && !invalidSelection,
  });
  const source = query.data;
  const binding =
    source?.status === 'ready' ? JSON.stringify([locale, source.asOf]) : (visit.binding ?? JSON.stringify([locale]));
  const transfer = source ? visit.accept(source, binding, address.cursor ?? null, source.status === 'ready') : false;
  useLayoutEffect(() => {
    visit.mounts++;
    return () => {
      visit.mounts--;
      queueMicrotask(() => {
        if (!visit.mounts && !visit.pending?.loading) visit.retire();
      });
    };
  }, [visit]);
  useLayoutEffect(() => {
    if (transfer && visit.active) heading.current?.focus({ preventScroll: true });
  }, [source, transfer, visit]);
  const state: PublicCollectionDiscoveryState = invalidCursor
    ? { status: 'restart' }
    : invalidSelection
      ? { status: 'invalid-selection' }
      : (query.data ?? { status: 'loading' });
  const { pathname, search, hash } = router.history.location;
  const href = (coordinate: Coordinate) => collectionWindowHref(pathname, search, hash, coordinate);
  const revision = visit.revision;
  const current = () =>
    visit.active &&
    visit.revision === revision &&
    (!source || visit.source?.deref() === source) &&
    !visit.pending?.loading;
  const move = (event: MouseEvent<HTMLAnchorElement>, movement: Movement, coordinate: Coordinate) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!current() || query.isFetching) return;
    const target = href(coordinate);
    if (!visit.start(coordinate, movement, target, event.currentTarget)) return;
    router.history.push(target);
  };
  const onRetry = () => {
    if (!current() || retrying.current || query.isFetching) return;
    retrying.current = true;
    if (visit.pending && !visit.retry()) {
      retrying.current = false;
      return;
    }
    void query.refetch().finally(() => {
      retrying.current = false;
    });
  };
  return (
    <PublicCollectionDiscoveryPage
      renderCollection={renderPublicCollection}
      state={state}
      locale={locale}
      selection={selection}
      onSelect={(next) => router.history.push(publicCollectionDirectoryHref(locale, next))}
      start={<ListsStart headingRef={heading} introductory={!address.cursor && !Object.keys(selection).length} />}
      {...(address.cursor ? { cursor: address.cursor } : {})}
      continuation={invalidCursor || address.cursor !== undefined}
      retrying={query.isFetching}
      onRetry={onRetry}
      navigation={{
        ...(visit.previous === undefined ? {} : { previous: visit.previous }),
        hasPrevious: visit.previous !== undefined,
        pending: !!visit.pending?.loading || query.isFetching,
        href,
        move,
      }}
    />
  );
}
