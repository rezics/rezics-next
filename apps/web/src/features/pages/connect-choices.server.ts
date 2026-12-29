import type { KernelClient } from '@rezics/client';
import { loadRealmDiscovery, publicRealmDestinations } from '../../community/realm-discovery/source';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { readHomeRealm } from './realm-lookup';

export const connectChoicesPath = '/api/connect/choices';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// A single public choice or bounded directory page. Never accept a clip, source URL or viewer.
export async function connectChoices(request: Request, anonymous: () => KernelClient) {
  const headers = { 'cache-control': 'private, no-store' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
  const params = new URL(request.url).searchParams;
  const subject = params.get('subject');
  const realmId = params.get('realm');
  const address = params.get('address');
  const cursor = params.get('cursor');
  const unavailable = () => new Response(null, { status: 503, headers });
  const page = (choices: { id: string; label: string; details: string }[], next: string | null = null) =>
    Response.json({ choices, next }, { headers });
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8000)]);
  try {
    if (params.size === 1 && subject && uuid.test(subject)) {
      const result = await anonymous().subjects.previews.get({
        query: { ids: subject },
        fetch: { signal, cache: 'no-store' },
      });
      if (result.status !== 200 || result.error || !result.data) return unavailable();
      const preview = result.data.previews.find((entry) => entry.original === subject && entry.summary.id === subject);
      return page(
        preview
          ? [
              {
                id: subject,
                label: preview.summary.label?.value.slice(0, 256) ?? '',
                details: preview.typeLabel?.slice(0, 256) ?? '',
              },
            ]
          : [],
      );
    }
    const target =
      realmId && isPublicationScopeId(realmId)
        ? { realmId }
        : address && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(address)
          ? { address }
          : undefined;
    if (params.size === 1 && target) {
      const result = await readHomeRealm(anonymous(), target, undefined, signal);
      if (result.status !== 'ready')
        return result.status === 'unavailable' || result.status === 'closed' ? unavailable() : page([]);
      const realm = result.realm;
      return page([{ id: realm.realmId, label: realm.title.slice(0, 256), details: realm.address ?? '' }]);
    }
    if (
      params.get('realms') === 'all' &&
      params.size === (cursor === null ? 1 : 2) &&
      (cursor === null || (cursor.length > 0 && cursor.length <= 4096))
    ) {
      const result = await loadRealmDiscovery(anonymous(), {
        sort: 'all',
        limit: 20,
        ...(cursor ? { cursor } : {}),
        signal,
      });
      if (result.kind === 'restart') return new Response(null, { status: 409, headers });
      if (result.kind !== 'ready') return unavailable();
      return page(
        publicRealmDestinations(result.realms).map(({ realmId, name, address }) => ({
          id: realmId,
          label: name.slice(0, 256),
          details: address ?? '',
        })),
        result.next,
      );
    }
    return new Response(null, { status: 400, headers });
  } catch {
    return unavailable();
  }
}
