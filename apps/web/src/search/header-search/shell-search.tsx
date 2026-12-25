import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { getLocale } from '../../paraglide/runtime.js';
import { searchFormFields, searchLoaderDeps } from '../search-params';
import { searchResourceScopeAction } from '../advanced-scope';
import { searchResourceScopeName } from './scope-chip';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { useSession } from '../../session/query';
import { recentBucket } from '../recent-history';
import { useRecentHistory } from '../recent-history-hook';
import { HeaderSearch } from './header-search';
import { headerSearchAction } from './authority';
import { loadScopedHeaderSuggestions } from './suggestions';
import type { ListSearch, SearchLookup, SearchScope } from './types';
import { headerSearchSessionKey, currentHeaderSearchSession, observeHeaderSearchSession } from './session-key';
import { useHeaderSearchPreset, useMountedListSearch } from './preset';
import { isGeneralSearchPath } from '../search-address';
import { prepareSubmittedSearch } from '../search-visit-code';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../search-input/intake';
import { useSearchComposer } from './filter-region';
import { searchSessionOwner } from '../search-session-owner';
import { capturePrefix, retirePrefix, returningPrefix } from './prefix-return';
import { retireSearchResultReturn } from '../search-window/result-return';

/** One responsive owner in AppShell. Route filters register their real controls through the provider. */
export function ShellSearch({
  scope,
  presentation = 'responsive',
  primary,
  lookups,
}: {
  primary?: ListSearch | undefined;
  lookups?: readonly SearchLookup[];
  scope?: SearchScope;
  presentation?: 'responsive' | 'icon' | 'field';
} = {}) {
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
  const [generation, reset] = useState(0);
  useEffect(
    () =>
      observeSession(() => {
        retirePrefix(router);
        retireSearchResultReturn(router);
        reset((value) => value + 1);
      }),
    [observeSession, router],
  );
  const bucket = recentBucket(session.state, session.subject);
  const history = useRecentHistory(bucket);
  const pageScope = scope ?? preset?.scope;
  const standalone = isGeneralSearchPath(location.pathname);
  const committed = standalone || Boolean(preset?.committed);
  const params = committed
    ? location.publicHref.length <= SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT
      ? parseSearch(location.searchStr)
      : {}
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
        name: remembered?.name.trim() || searchResourceScopeName(resource),
        ...(remembered?.image ? { image: remembered.image } : {}),
        searchAction: searchResourceScopeAction(getLocale(), resource),
      }
    : committed && searchState.invalidInput?.key === 'filter'
      ? { kind: 'Realm', id: '', name: m.search_history_unavailable({}, { locale: getLocale() as never }) }
      : undefined;
  const activeScope = standalone ? routeScope : (pageScope ?? routeScope);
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
  // The Zone masthead can replace the field with an icon while the same list remains mounted.
  const list = !standalone && !scope ? (primary ?? preset?.list) : undefined;
  const composer = useSearchComposer();
  const reader = searchSessionOwner(session);
  useLayoutEffect(() => {
    const prefix = returningPrefix(router, location, reader);
    if (prefix) composer?.current?.restorePrefix(prefix.query, prefix.type);
  }, [router, location, reader, composer]);
  useMountedListSearch(primary ? undefined : list);
  return (
    <HeaderSearch
      // Retire the input and its private draft together when an admitted lookup disappears.
      key={
        lookups
          ? JSON.stringify([location.pathname, generation, !!list, lookups.map(({ id }) => id)])
          : list
            ? JSON.stringify([location.pathname, generation])
            : 'search'
      }
      lookups={lookups}
      list={list}
      keyboardShortcut
      nativeEntry={
        !list && presentation === 'responsive' && !hydrated && Boolean(headerSearchAction(getLocale(), activeScope))
      }
      presentation={presentation !== 'icon' && (list || lookups?.length) ? 'field' : presentation}
      locale={getLocale()}
      history={history}
      loadScopedSuggestions={loadScopedHeaderSuggestions}
      session={session}
      readSession={readSession}
      observeSession={observeSession}
      scope={list ? undefined : activeScope}
      initialQuery={list?.query ?? initialQuery}
      draftKey={list ? JSON.stringify([list.draftKey ?? location.href, list.query]) : draftKey}
      committed={committed}
      standalone={standalone}
      fields={list ? undefined : fields}
      pages={preset?.pages}
      isCurrentPreset={
        list || lookups
          ? () =>
              preset?.isCurrent?.() !== false &&
              headerSearchSessionKey(readSession()) === headerSearchSessionKey(session)
          : preset?.isCurrent
      }
      onFollowSuggestion={(href, query, type) => {
        if (reader && headerSearchSessionKey(session) === headerSearchSessionKey(readSession()))
          capturePrefix(router, href, reader, query, type);
      }}
      onNavigate={(href) => {
        prepareSubmittedSearch(href);
        void navigate({ href });
      }}
    />
  );
}
