import { createKernelClient } from '@rezics/client';
import { useEffect, useMemo, useState } from 'react';
import {
  RealmDiscoverySection,
  type RealmDiscoveryEntry,
  type RealmDiscoverySort,
  type RealmDiscoveryState,
} from '../../../../community/realm-discovery';
import { loadRealmDiscovery } from '../../../../community/realm-discovery/source';
import realm from '../../../../kernel/recorded/board-realm-realm.json';
import { getLocale } from '../../../../paraglide/runtime.js';

// Presentation fixtures only: these responses make no claim that this Realm qualified in a native window.
export const discoveryRealm: RealmDiscoveryEntry = {
  realmId: realm.realm.realmId,
  address: realm.realm.address,
  name: realm.realm.title,
  description: realm.realm.summary,
  visibility: 'public',
  joinPolicy: 'open',
  avatar: null,
};
type Example = 'available' | 'sparse' | 'empty' | 'loading' | 'unavailable' | 'closed';
const continuation = 'realm-discovery-pattern-continuation';

/** Story-only transport exercises the shared adapter; the section receives only its declared public props. */
export function DiscoveryFixture({
  variant = 'available',
  sort = 'popular',
}: {
  variant?: Example;
  sort?: RealmDiscoverySort;
}) {
  const [state, setState] = useState<RealmDiscoveryState>({ kind: 'loading' });
  const client = useMemo(() => {
    let attempts = 0;
    return createKernelClient('https://kernel.story', {
      fetch: Object.assign(
        async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
          const url = new URL(new Request(input, init).url);
          if (url.pathname !== '/v1/realms/discovery' || url.searchParams.get('sort') !== sort)
            return Response.json({ code: 'not_found' }, { status: 404 });
          attempts++;
          if (variant === 'closed') return Response.json({ code: 'platform_closed' }, { status: 403 });
          if (variant === 'unavailable' && attempts === 1)
            return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
          if (variant === 'empty') return Response.json({ realms: [], next: null });
          if (variant === 'sparse' && !url.searchParams.has('cursor'))
            return Response.json({ realms: [], next: continuation });
          if (url.searchParams.has('cursor') && url.searchParams.get('cursor') !== continuation)
            return Response.json({ code: 'invalid_cursor' }, { status: 400 });
          return Response.json({ realms: [discoveryRealm], next: null });
        },
        { preconnect() {} },
      ),
    });
  }, [sort, variant]);
  useEffect(() => {
    let current = true;
    setState({ kind: 'loading' });
    if (variant !== 'loading')
      void loadRealmDiscovery(client, { sort }).then((value) => {
        if (current) setState(value);
      });
    return () => {
      current = false;
    };
  }, [client, sort, variant]);
  async function read(cursor?: string) {
    setState({ kind: 'loading' });
    setState(await loadRealmDiscovery(client, { sort, ...(cursor === undefined ? {} : { cursor }) }));
  }
  const next = state.kind === 'ready' ? state.next : null;
  return (
    <div className="mx-auto w-full max-w-xl p-4 sm:p-6">
      <RealmDiscoverySection
        sort={sort}
        state={state}
        locale={getLocale()}
        {...(next === null ? {} : { onNext: () => void read(next) })}
        onRetry={() => void read()}
      />
    </div>
  );
}
