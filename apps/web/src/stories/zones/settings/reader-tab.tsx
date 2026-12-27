import { useMemo } from 'react';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { getLocale, isLocale } from '../../../paraglide/runtime.js';
import { isZoneSubjectId } from '../../../zones/destinations';
import { validZoneFocus, zoneConfiguredRoute } from '../../../zones/visit';
import { PageStory } from '../../page';
import { installRoutedZoneFixture, ownerAuthorization, type RoutedZoneFixture } from './routed-fixture';

function routeAt(path: string) {
  const [, locale, group, id, ...parts] = path.split('/');
  const route = zoneConfiguredRoute(parts.join('/'));
  if (locale && isLocale(locale) && group === 'zones' && id && isZoneSubjectId(id) && route !== undefined)
    return { locale, id, route };
}

const pageUrl = (id: string) => `${storyKernelOrigin}/v1/zones/${id}:readPage`;

/** Only the recorded page operation crosses tabs. The editing session and its draft stay in this canvas. */
export function useZoneReaderTabs(fixture: RoutedZoneFixture) {
  return useMemo(() => {
    const visit = crypto.randomUUID();
    return {
      prepareFixture() {
        const release = installRoutedZoneFixture(fixture);
        const read = globalThis.fetch;
        const channel = new BroadcastChannel(visit);
        channel.onmessage = async ({ data }) => {
          if (data?.id !== fixture.id || typeof data.body !== 'string' || typeof data.key !== 'string') return;
          try {
            const url = new URL(pageUrl(fixture.id));
            url.search = data.query;
            const result = await read(url, {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                ...(data.member ? { authorization: ownerAuthorization } : {}),
              },
              body: data.body,
            });
            channel.postMessage({ key: data.key, status: result.status, body: await result.text() });
          } catch {
            channel.postMessage({ key: data.key, status: 503 });
          }
        };
        return () => {
          channel.close();
          release();
        };
      },
      previewNewTabs(url: URL) {
        const target = routeAt(url.pathname);
        if (!target || target.id !== fixture.id) return;
        const tab = new URL('iframe.html', window.location.href);
        tab.searchParams.set('viewMode', 'story');
        tab.searchParams.set('id', 'zones-settings-configured-sites--saved-reader-tab');
        tab.searchParams.set('globals', 'locale:' + target.locale);
        tab.searchParams.set('visit', visit);
        tab.searchParams.set('page', url.pathname);
        if (fixture.guestDocument) tab.searchParams.set('guest', '1');
        const focus = url.searchParams.get('focus');
        if (validZoneFocus(focus)) tab.searchParams.set('focus', focus);
        tab.hash = url.hash;
        return tab;
      },
    };
  }, [fixture]);
}

function receivePages(visit: string, id: string) {
  const previous = globalThis.fetch;
  const read = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin + url.pathname !== pageUrl(id)) return previous(input, init);
      const request = new Request(input, init);
      const body = await request.text();
      const channel = new BroadcastChannel(visit);
      const key = crypto.randomUUID();
      return new Promise<Response>((resolve) => {
        function finish(status: number, body?: string) {
          clearTimeout(timer);
          channel.close();
          resolve(
            new Response(body ?? '{}', {
              status,
              headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
            }),
          );
        }
        const timer = setTimeout(() => finish(503), 4000);
        channel.onmessage = ({ data }) => {
          if (data?.key === key && data.status) finish(data.status, data.body);
        };
        channel.postMessage({
          key,
          id,
          query: url.search,
          body,
          member: request.headers.get('authorization') === ownerAuthorization,
        });
      });
    },
    { preconnect: previous.preconnect },
  ) as typeof fetch;
  globalThis.fetch = read;
  return () => {
    if (globalThis.fetch === read) globalThis.fetch = previous;
  };
}

export function SavedReader({ fallbackId }: { fallbackId: string }) {
  const args = new URLSearchParams(location.search);
  const target = routeAt(args.get('page') ?? '');
  const visit = args.get('visit');
  if (!visit)
    return (
      <PageStory
        visitor="Signed Out"
        path={`/zones/${fallbackId}/guide`}
        prepareFixture={() => installRoutedZoneFixture({ id: fallbackId, privateSite: true })}
      />
    );
  if (!target || !/^[a-f0-9-]{36}$/.test(visit) || target.locale !== getLocale()) return null;
  const guest = args.get('guest') === '1';
  const focus = args.get('focus');
  const suffix = validZoneFocus(focus) ? '?focus=' + focus : location.hash;
  return (
    <PageStory
      visitor={guest ? 'Signed Out' : 'Signed In'}
      credentialMode={guest ? 'anonymous' : 'session'}
      path={`/zones/${target.id}${target.route ? '/' + target.route : ''}${suffix}`}
      prepareFixture={() => receivePages(visit, target.id)}
    />
  );
}
