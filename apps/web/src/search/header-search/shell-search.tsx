import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { realmCatalogueOverlayHost } from '../../community/realm-community/views';
import { getLocale } from '../../paraglide/runtime.js';
import { searchFormFields, searchLoaderDeps } from '../search-params';
import { searchResourceScopeAction, searchResourceScopeName } from '../advanced-scope';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { useSession } from '../../session/query';
import { recentBucket } from '../recent-history';
import { useRecentHistory } from '../recent-history-hook';
import { HeaderSearch } from './header-search';
import { headerSearchAction } from './authority';
import { loadScopedHeaderSuggestions } from './suggestions';
import type { SearchScope } from './types';
import { currentHeaderSearchSession, headerSearchSessionKey, observeHeaderSearchSession } from './session-key';
import { useHeaderSearchPreset } from './preset';
import { isGeneralSearchPath, searchOverlayAt, searchOverlayHref } from '../search-overlay-address';
import { loadSearchOverlay, prepareSubmittedSearch } from '../search-overlay-code';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../search-input/intake';
import {
  admitSearchReturnComposer,
  isSearchResultReturning,
  retireSearchResultReturn,
} from '../search-window/result-return';

const Overlay = lazy(loadSearchOverlay);

/** One responsive owner in AppShell. Route filters register their real controls through the provider. */
export function ShellSearch({
  scope,
  presentation = 'responsive',
}: { scope?: SearchScope; presentation?: 'responsive' | 'icon' | 'field' } = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const preset = useHeaderSearchPreset();
  const session = useSession();
  const client = useQueryClient();
  const readSession = useCallback(() => currentHeaderSearchSession(client), [client]);
  const observeSession = useCallback((retire: () => void) => observeHeaderSearchSession(client, retire), [client]);
  useEffect(() => observeSession(() => retireSearchResultReturn(router)), [observeSession, router]);
  const bucket = recentBucket(session.state, session.subject);
  const history = useRecentHistory(bucket);
  const pageScope = scope ?? preset?.scope;
  useEffect(() => {
    if (pageScope) history.remember('', pageScope);
  }, [pageScope, bucket]);
  const address = searchOverlayAt(location.publicHref);
  const overlay = hydrated ? address : undefined;
  const host = location.publicHref.split('#')[0]!;
  const realmHost = pageScope?.kind === 'Realm';
  const overlayHost = realmHost ? realmCatalogueOverlayHost(location.publicHref) : host;
  const previousHost = useRef(host);
  if (!address) previousHost.current = location.publicHref;
  const committed = Boolean(overlay || preset?.committed);
  const params = overlay
    ? location.publicHref.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT
      ? parseSearch(overlay.search)
      : {}
    : preset?.committed
      ? parseSearch(location.searchStr)
      : (preset?.params ?? {});
  const searchState = searchLoaderDeps(params);
  const resource = searchState.resourceScope;
  const kind = resource?.kind === 'realm' ? 'Realm' : 'Collection';
  const remembered = resource
    ? pageScope?.kind === kind && pageScope.id.toLowerCase() === resource.id
      ? pageScope
      : history.entries.find(({ scope }) => scope?.kind === kind && scope.id.toLowerCase() === resource.id)?.scope
    : undefined;
  const routeScope: SearchScope | undefined = resource
    ? {
        kind,
        id: resource.id,
        name: remembered?.name ?? searchResourceScopeName(resource),
        ...(remembered?.image ? { image: remembered.image } : {}),
        searchAction: searchResourceScopeAction(getLocale(), resource),
      }
    : committed && searchState.invalidInput?.key === 'filter'
      ? { kind: 'Realm', id: '', name: m.search_history_unavailable({}, { locale: getLocale() as never }) }
      : undefined;
  const retainedZone =
    overlay?.zone && pageScope?.kind === 'Zone' && overlay.zone === pageScope.id && pageScope.searchAction
      ? { ...pageScope, searchAction: headerSearchAction(getLocale())! }
      : undefined;
  const activeScope = overlay ? (routeScope ?? retainedZone) : (pageScope ?? routeScope);
  const fields = searchFormFields(params);
  const query = Array.isArray(params.q) ? params.q[0] : params.q;
  const initialQuery = typeof query === 'string' ? query : '';
  const draftKey = JSON.stringify([
    location.pathname,
    committed ? (location.state.__TSR_key ?? location.href) : null,
    activeScope?.kind,
    activeScope?.id,
    activeScope?.searchAction,
    initialQuery,
    fields,
  ]);
  return (
    <HeaderSearch
      keyboardShortcut
      nativeEntry={presentation === 'responsive' && !hydrated && Boolean(headerSearchAction(getLocale(), activeScope))}
      presentation={presentation}
      locale={getLocale()}
      history={history}
      loadScopedSuggestions={loadScopedHeaderSuggestions}
      session={session}
      readSession={readSession}
      observeSession={observeSession}
      scope={activeScope}
      initialQuery={initialQuery}
      draftKey={draftKey}
      committed={committed}
      hostPath={host}
      fields={fields}
      pages={preset?.pages}
      isCurrentPreset={!overlay || retainedZone ? preset?.isCurrent : undefined}
      overlay={
        overlay
          ? {
              historyKey: JSON.stringify([location.state.__TSR_key ?? location.href, headerSearchSessionKey(session)]),
              ...(isSearchResultReturning(router)
                ? { admitReturnComposer: (composer: HTMLElement) => admitSearchReturnComposer(router, composer) }
                : {}),
              results: (
                <Suspense
                  fallback={
                    <p role="status" className="text-sm text-muted-foreground">
                      {m.header_search_loading()}
                    </p>
                  }
                >
                  <Overlay address={overlay} />
                </Suspense>
              ),
              dismiss() {
                const previous = realmHost ? realmCatalogueOverlayHost(previousHost.current) : previousHost.current;
                const href = previous.split('#')[0] === host ? previousHost.current : host;
                void navigate({ href, replace: true, resetScroll: false, hashScrollIntoView: false });
              },
            }
          : undefined
      }
      onNavigate={(href, selectedScope) => {
        const target = new URL(href, 'https://rezics.invalid');
        if (isGeneralSearchPath(target.pathname)) {
          const zone =
            selectedScope?.kind === 'Zone' && pageScope?.kind === 'Zone' && selectedScope.id === pageScope.id
              ? selectedScope.id
              : null;
          const destination = searchOverlayHref(overlayHost, target.search, target.hash === '#search-filters', zone);
          prepareSubmittedSearch(destination);
          void navigate({
            href: destination,
            resetScroll: false,
            hashScrollIntoView: false,
          });
        } else void navigate({ href });
      }}
    />
  );
}
