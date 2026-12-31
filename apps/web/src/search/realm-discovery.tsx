import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AnyRouter } from '@tanstack/react-router';
import { RealmDiscoverySection, type RealmDiscoverySort, type RealmDiscoveryState } from '../community/realm-discovery';
import {
  readRealmDiscovery,
  readRealmDiscoveryQuery,
  type RealmDiscoveryReader,
  type RealmDiscoveryWindow,
} from './realm-discovery-loader';
import { realmDiscoveryOwnedWindow, sameRealmDiscoveryOwner, type RealmDiscoveryOwner } from './realm-discovery-owner';
import { useRealmPageFocus } from './realm-page-focus';
import { createRealmPageProgress } from './realm-page-progress';
import { useRealmDirectoryReturn } from './realm-directory-return';
import { ResourceMoreActions } from '../report/content-actions';
import { readReportVerification } from '../report/verification-config';

type RealmDiscoveryProps = {
  initial: RealmDiscoveryState;
  locale: string;
  sort?: RealmDiscoverySort;
  read?: RealmDiscoveryReader;
  directoryRouter?: AnyRouter;
};

/** Search owns request/continuation state; Content owns the only card renderer and GET adapter. */
export function SearchRealmDiscovery(props: RealmDiscoveryProps) {
  const sort = props.sort ?? 'popular';
  return <SearchRealmDiscoveryPage key={JSON.stringify([props.locale, sort])} {...props} sort={sort} />;
}

function SearchRealmDiscoveryPage({
  initial,
  locale,
  sort = 'popular',
  read = readRealmDiscovery,
  directoryRouter,
}: RealmDiscoveryProps) {
  const client = useQueryClient();
  const owner = useMemo<RealmDiscoveryOwner>(() => ({ locale, sort, read, client }), [locale, sort, read, client]);
  const initialState = useRef(initial).current;
  const [snapshot, setSnapshot] = useState<
    RealmDiscoveryWindow & { owner: RealmDiscoveryOwner; cursor: string | undefined }
  >();
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const active = useRef<ReturnType<typeof createRealmPageProgress> | null>(null);
  const window = realmDiscoveryOwnedWindow(snapshot, owner, initialState);
  const reportVerification = useQuery({
    queryKey: ['report-verification'],
    queryFn: () => readReportVerification(),
    enabled: window.state.kind === 'ready' && window.state.realms.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const currentWindow = useRef(window);
  currentWindow.current = window;
  const isCurrent = () => currentWindow.current.state === window.state && !currentWindow.current.pending;
  const focus = useRealmPageFocus(owner, window.pending, window);
  const { startCursor, open } = useRealmDirectoryReturn(
    directoryRouter,
    owner,
    focus.rootRef,
    window,
    snapshot?.cursor,
  );

  useEffect(() => {
    const replacing = snapshotRef.current !== undefined && !sameRealmDiscoveryOwner(snapshotRef.current.owner, owner);
    const page = createRealmPageProgress({
      ...(startCursor !== undefined ? { startCursor } : {}),
      ...(initialState.kind !== 'loading' && !replacing ? { initial: initialState } : {}),
      read: ({ cursor, signal }) => readRealmDiscoveryQuery(client, locale, sort, cursor, read, signal),
      publish: (next) => setSnapshot({ ...next, owner, cursor: page.currentCursor() }),
    });
    active.current = page;
    setSnapshot({ ...page.snapshot(), owner, cursor: page.currentCursor() });
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void page.start();
    });
    return () => {
      mounted = false;
      page.dispose();
      if (active.current === page) active.current = null;
    };
  }, [client, initialState, locale, owner, read, sort, startCursor]);

  return (
    <div
      ref={focus.rootRef}
      className="space-y-3"
      aria-busy={window.pending}
      onClickCapture={focus.captureActivation}
      onClick={directoryRouter ? open : undefined}
    >
      <RealmDiscoverySection
        sort={sort}
        state={window.state}
        cursor={snapshot && sameRealmDiscoveryOwner(snapshot.owner, owner) ? snapshot.cursor : undefined}
        onFirst={() => {
          if (isCurrent()) void active.current?.first();
        }}
        locale={locale}
        pending={window.pending}
        retry={window.retry}
        restart={window.restart}
        renderActions={(realm, href) => (
          <ResourceMoreActions
            contentTitle={realm.name}
            target={{ kind: 'realm', id: realm.realmId }}
            canonicalHref={href}
            verification={reportVerification.data}
            sourceIsCurrent={isCurrent}
          />
        )}
        {...(!window.retry && window.state.kind === 'ready' && window.state.next !== null
          ? {
              onNext: () => {
                if (isCurrent()) void active.current?.next();
              },
            }
          : {})}
        {...(!window.pending && window.retry ? { onRetry: () => void active.current?.retry() } : {})}
      />
    </div>
  );
}
