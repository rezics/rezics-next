import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { getLocale } from '../../paraglide/runtime.js';
import { searchFormFields, searchLoaderDeps } from '../search-params';
import { searchResourceScopeAction, searchResourceScopeName } from '../advanced-scope';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { useSession } from '../../session/query';
import { recentBucket } from '../recent-history';
import { useRecentHistory } from '../recent-history-hook';
import { HeaderSearch } from './header-search';
import { loadScopedHeaderSuggestions } from './suggestions';
import type { SearchScope } from './types';
import { currentHeaderSearchSession, observeHeaderSearchSession } from './session-key';
import { useHeaderSearchPreset } from './preset';

/** One responsive owner in AppShell. Route filters register their real controls through the provider. */
export function ShellSearch({ scope, compact = false }: { scope?: SearchScope; compact?: boolean } = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const preset = useHeaderSearchPreset();
  const session = useSession();
  const client = useQueryClient();
  const readSession = useCallback(() => currentHeaderSearchSession(client), [client]);
  const observeSession = useCallback((retire: () => void) => observeHeaderSearchSession(client, retire), [client]);
  const bucket = recentBucket(session.state, session.subject);
  const history = useRecentHistory(bucket);
  const pageScope = scope ?? preset?.scope;
  useEffect(() => {
    if (pageScope) history.remember('', pageScope);
  }, [pageScope, bucket]);
  const committed = preset?.committed ?? /(?:^|\/)search\/?$/.test(location.pathname);
  const params = committed ? parseSearch(location.searchStr) : (preset?.params ?? {});
  const searchState = searchLoaderDeps(params);
  const resource = searchState.resourceScope;
  const kind = resource?.kind === 'realm' ? 'Realm' : 'Collection';
  const remembered = resource
    ? history.entries.find(({ scope }) => scope?.kind === kind && scope.id.toLowerCase() === resource.id)?.scope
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
  const activeScope = pageScope ?? routeScope;
  const fields = searchFormFields(params);
  const initialQuery = typeof params.q === 'string' ? params.q : '';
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
      presentation={compact ? 'icon' : 'responsive'}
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
      fields={fields}
      pages={preset?.pages}
      isCurrentPreset={preset?.isCurrent}
      onNavigate={(href) => {
        void navigate({ href });
      }}
    />
  );
}
