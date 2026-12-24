import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { getLocale } from '../../paraglide/runtime.js';
import { searchFormFields, searchLoaderDeps } from '../search-params';
import { searchResourceScopeAction, searchResourceScopeName } from '../advanced-scope';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { useSession } from '../../session/query';
import { recentBucket } from '../recent-history';
import { useRecentHistory } from '../recent-history-hook';
import { ListSearchField } from './list-search';
import { HeaderSearch } from './header-search';
import { headerSearchAction } from './authority';
import { loadScopedHeaderSuggestions } from './suggestions';
import type { SearchScope } from './types';
import { headerSearchSessionKey, currentHeaderSearchSession, observeHeaderSearchSession } from './session-key';
import { useHeaderSearchPreset, useMountedListSearch } from './preset';
import { isGeneralSearchPath, searchPageHref } from '../search-address';
import { prepareSubmittedSearch } from '../search-visit-code';
import { SEARCH_VISIT_ADDRESS_CHARACTER_LIMIT } from '../search-input/intake';
import { retireSearchResultReturn } from '../search-window/result-return';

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
  const [generation, reset] = useState(0);
  useEffect(
    () =>
      observeSession(() => {
        retireSearchResultReturn(router);
        reset((value) => value + 1);
      }),
    [observeSession, router],
  );
  const bucket = recentBucket(session.state, session.subject);
  const history = useRecentHistory(bucket);
  const pageScope = scope ?? preset?.scope;
  useEffect(() => {
    if (pageScope) history.remember('', pageScope);
  }, [pageScope, bucket]);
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
        name: remembered?.name ?? searchResourceScopeName(resource),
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
  const list = !standalone && !scope && presentation === 'responsive' ? preset?.list : undefined;
  useMountedListSearch(list);
  if (list) {
    const sessionKey = headerSearchSessionKey(session);
    return (
      <ListSearchField
        key={JSON.stringify([location.href, list.query, generation])}
        list={list}
        current={() => preset?.isCurrent?.() !== false && headerSearchSessionKey(readSession()) === sessionKey}
        openGlobal={() => void navigate({ href: searchPageHref(getLocale()) })}
      />
    );
  }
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
      standalone={standalone}
      fields={fields}
      pages={preset?.pages}
      isCurrentPreset={preset?.isCurrent}
      onNavigate={(href) => {
        prepareSubmittedSearch(href);
        void navigate({ href });
      }}
    />
  );
}
