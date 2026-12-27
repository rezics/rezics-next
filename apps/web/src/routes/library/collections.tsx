import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { createFileRoute, useLocation } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { readCollectionWindow } from '../../library/collections/directory/mine-collections-window';
import { MineCollectionsCurrentViewer } from '../../library/collections/directory/mine-collections-page';
import { MineCollectionsWindowsVisit } from '../../library/collections/directory/mine-collections-windows/visit';
import { admitMineCollectionsAddress } from '../../library/collections/directory/mine-collections-address';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/library/collections')({
  beforeLoad: requireSignedIn,
  staticData: { readingWindowSearch: /^(cursor|layout)$/ },
  validateSearch: admitMineCollectionsAddress,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, abortController }) => readCollectionWindow(deps, abortController?.signal),
  head: ({ match }) =>
    pageHead({ title: m.library_collections_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => {
    const initial = Route.useLoaderData();
    // The current location changes before the active match's search while a loader is pending.
    const location = useLocation();
    const windows = useRef<MineCollectionsWindowsVisit | null>(null);
    if (!windows.current) windows.current = new MineCollectionsWindowsVisit();
    useEffect(() => windows.current!.attach(), []);
    if (location.pathname.replace(/\/$/, '') !== '/library/collections') return null;
    const search = admitMineCollectionsAddress(location.search);
    return (
      <MineCollectionsCurrentViewer
        initial={initial}
        windows={windows.current}
        locationKey={location.href}
        layout={search.layout}
        {...(search.title ? { title: search.title } : {})}
        {...(search.addressError ? { addressError: search.addressError } : {})}
        {...(search.cursor ? { cursor: search.cursor } : {})}
      />
    );
  },
});
