import { pageHead } from '../shell/head';
import { coverSrc } from '../media/cover-src';
import type { Locale } from '../paraglide/runtime.js';
import type { RealmPageData } from './realm-page-model';

export function communityPageHead(page: RealmPageData | undefined, origin: string, locale: string, path: string) {
  const context = { origin, locale: locale as Locale, path };
  if (page?.realm.visibility !== 'public' || page.realm.nativeSource?.realm.discoverability === 'unlisted')
    return pageHead({ robots: 'noindex, follow' }, context);
  const realm = page.realm;
  const canonical = `${origin}/${locale}${path}`;
  const description = realm.summary ?? '';
  const visual = realm.presentation?.state === 'available' ? realm.presentation.value.banner : undefined;
  const banner = visual?.state === 'available' ? visual.value : undefined;
  const variant = banner?.variants.find((candidate) => candidate.format === 'webp') ?? banner?.variants.at(-1);
  const image =
    banner && variant
      ? {
          url: coverSrc(banner.id, variant.format, variant.width),
          width: variant.width,
          height: variant.height,
          alt: realm.title,
        }
      : undefined;
  return pageHead(
    {
      title: realm.title,
      description,
      type: 'website',
      ...(image ? { image } : {}),
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', name: realm.title, description, url: canonical, inLanguage: locale },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'REZICS', item: `${origin}/${locale}` },
              { '@type': 'ListItem', position: 2, name: realm.title },
            ],
          },
        ],
      },
    },
    context,
  );
}
