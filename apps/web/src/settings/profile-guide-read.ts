import type { KernelClient } from '@rezics/client';
import { readWithin } from '../kernel/read-deadline';
import { guidePage } from '../zones/guide-search';
import { readingSections, zoneReadingLayout } from '../zones/reading-layout';
import { receiveZonePage } from '../zones/receive';
import { zoneRouteHref } from '../zones/visit';
import { zoneHeadline, zoneLabel, zonePathLabel } from '../zones/zone-title';
import { profileGuide, type ShowcaseResult } from './profile-showcase';

type Guide = NonNullable<ReturnType<typeof profileGuide>>;
type CheckedPage =
  | { state: 'failed' | 'hidden' }
  | { state: 'public'; title: string; sections: ReturnType<typeof readingSections> };

async function checkPage(client: KernelClient, { zoneId, route, locale }: Guide, caller?: AbortSignal) {
  return readWithin<CheckedPage>(
    async (signal) => {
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
        title: [title, '/' + route, zone !== title && zone].filter(Boolean).join(' · '),
        sections: readingSections(layout, locale),
      };
    },
    caller,
    4000,
  ).catch((): CheckedPage => ({ state: 'failed' }));
}

// One fresh page per localized route in this batch. A missing section never resolves to its parent.
export function profileGuideChecks(client: KernelClient, caller?: AbortSignal) {
  const pages = new Map<string, Promise<CheckedPage>>();
  return async (id: string): Promise<ShowcaseResult> => {
    const guide = profileGuide(id);
    if (!guide) return { state: 'hidden' };
    const key = zoneRouteHref(guide.locale, guide.zoneId, guide.route);
    const pending = pages.get(key) ?? checkPage(client, guide, caller);
    pages.set(key, pending);
    const page = await pending;
    if (page.state !== 'public') return page;
    if (!guide.focus) return { state: 'public', title: page.title };
    const section = page.sections.find((item) => item.node === guide.focus);
    return section ? { state: 'public', title: section.text + ' · ' + page.title } : { state: 'hidden' };
  };
}
