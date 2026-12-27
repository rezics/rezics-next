import type { QueryClient } from '@tanstack/react-query';
import { notFound } from '@tanstack/react-router';
import type { ReadCredentialMode } from '../../reader/lifetime/contract';
import { getLocale } from '../../paraglide/runtime.js';
import type { CommunityRoutePage } from '../current-route-page';
import { addressedRealmQuery, realmPageQuery, type LocatedRealmResult } from '../realm-queries';
import {
  awaitRealmPageRead,
  captureRealmPageAdmission,
  isObsoleteRealmPageRead,
  ObsoleteRealmPageReadError,
  releaseRealmPageRead,
  realmPageQueryResultIsCurrent,
  realmPageReadWasCancelled,
  realmPageReadResultWasReplaced,
  type RealmPageAdmission,
  type RealmPageTarget,
} from '../realm-page-lifetime';

type Read = {
  client: QueryClient;
  signal: AbortSignal;
  credentialMode: ReadCredentialMode;
};

function queryFor(client: QueryClient, admission: RealmPageAdmission) {
  const { target, locale, credentialMode } = admission;
  if (target.kind === 'address') {
    const query = addressedRealmQuery(target.address, locale, credentialMode, admission);
    return {
      key: query.queryKey,
      ensure: () => client.ensureQueryData(query),
      refresh: () => client.fetchQuery({ ...query, staleTime: 0 }),
    };
  }
  const query = realmPageQuery(target.id, locale, credentialMode, admission);
  return {
    key: query.queryKey,
    ensure: () => client.ensureQueryData(query),
    refresh: () => client.fetchQuery({ ...query, staleTime: 0 }),
  };
}

/** The same original-read admission, exact Query commit and bounded cancellation recovery on all three routes. */
async function readRoute(
  request: Read,
  target: RealmPageTarget,
  expectedId?: string,
  redirectNamed?: (address: string) => never,
): Promise<CommunityRoutePage> {
  const { client, signal, credentialMode } = request;
  const locale = getLocale();
  const capture = () => captureRealmPageAdmission(client, { target, locale, credentialMode, signal });
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted || getLocale() !== locale) throw new ObsoleteRealmPageReadError();
    const original = capture();
    const query = queryFor(client, original);
    type Result = CommunityRoutePage | LocatedRealmResult;
    const current = (result: Result) =>
      result.admission.readId === original.readId && realmPageQueryResultIsCurrent(original, client, query.key, result);
    try {
      let result = await awaitRealmPageRead<Result>(original, query.ensure());
      if (signal.aborted || getLocale() !== locale) throw new ObsoleteRealmPageReadError();
      if (!current(result)) result = await awaitRealmPageRead<Result>(original, query.refresh());
      if (signal.aborted || getLocale() !== locale || !current(result)) throw new ObsoleteRealmPageReadError();
      const { admission } = result;
      const located = 'located' in result ? result.located : { kind: 'page' as const, page: result.page };
      if (located.kind === 'redirect') {
        if (!current(result)) throw new ObsoleteRealmPageReadError();
        releaseRealmPageRead(original);
        if (redirectNamed) return redirectNamed(located.address);
        // Management stays at the ID route. A reassigned address must never open another Realm's tools.
        return readRoute(request, { kind: 'address', address: located.address }, expectedId);
      }
      const { page } = located;
      if (expectedId && page.realm.id !== expectedId) throw notFound();
      if (!current(result)) throw new ObsoleteRealmPageReadError();
      releaseRealmPageRead(original, true);
      return { page, admission };
    } catch (error) {
      const cancelled = realmPageReadWasCancelled(original, client);
      const replaced = realmPageReadResultWasReplaced(original, client);
      releaseRealmPageRead(original);
      if (!isObsoleteRealmPageRead(error) && !cancelled) throw error;
      if (attempt > 0 || signal.aborted || getLocale() !== locale || replaced) {
        if (cancelled && !signal.aborted) throw new ObsoleteRealmPageReadError();
        throw error;
      }
    }
  }
  throw new ObsoleteRealmPageReadError();
}

export function readNamedRealm(request: Read, address: string) {
  return readRoute(request, { kind: 'address', address });
}

export function readRealmById(request: Read, id: string, redirectNamed?: (address: string) => never) {
  return readRoute(request, { kind: 'realm', id }, id, redirectNamed);
}
