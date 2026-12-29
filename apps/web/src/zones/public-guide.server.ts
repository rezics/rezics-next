import type { KernelClient } from '@rezics/client';
import { guidePage } from './guide-page';
import { readingSections, zoneReadingLayout } from './reading-layout';
import { receiveZonePage } from './receive';
import { zoneLabel } from './zone-identity';
import { zoneHeadline, zonePathLabel } from './zone-title';

type PublicGuidePage =
  | { state: 'failed' | 'hidden' }
  | { state: 'public'; page: string; zone: string | undefined; sections: Map<string, string> };

/** Disclose only titles indexed by the anonymous reader on the requested, listed primary route. */
export async function readPublicGuidePage(
  client: KernelClient,
  { zoneId, route, locale }: { zoneId: string; route: string; locale: string },
  signal: AbortSignal,
): Promise<PublicGuidePage> {
  const result = await client
    .zones({ id: zoneId })
    .$readPage.post(
      { target: { route }, languages: [locale] },
      { fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' } },
    );
  if ([401, 403, 404, 410].includes(result.status)) return { state: 'hidden' };
  if (result.status !== 200 || result.error) return { state: 'failed' };
  const page = receiveZonePage(result.data);
  if (!page) return { state: 'failed' };
  if (
    page.zone.id !== zoneId ||
    page.zone.visibility !== 'public' ||
    page.template.scope !== 'route' ||
    page.template.key !== route ||
    page.alias !== undefined ||
    page.subject !== undefined ||
    !page.zone.navigation.some((item) => item.route === route) ||
    !page.document.content.length ||
    !guidePage(page)
  )
    return { state: 'hidden' };
  const layout = zoneReadingLayout(page.document);
  if (layout.nodes.size !== page.document.content.length) return { state: 'hidden' };
  const zone = zoneLabel(page.zone, locale)?.text;
  const title = zoneHeadline(page.document, locale)?.text ?? zonePathLabel(route, locale);
  return {
    state: 'public',
    page: title,
    zone,
    sections: new Map(readingSections(layout, locale).map(({ node, text }) => [node, text])),
  };
}
