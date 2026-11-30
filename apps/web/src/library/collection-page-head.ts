import { createIsomorphicFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import { pageText } from '../features/pages/shared';
import { subjectHref } from '../subject/subject-href';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { pageHead, pageLinks, type HeadContext } from '../shell/head';
import { browserPublicOrigin, validatePublicOrigin } from '../shell/origin';
import { collectionRenderPolicy, type CollectionPageResult, type CollectionPolicyPage } from './collection-load';
import { collectionPublicItemList } from './collection-public-document';
import { libraryTitleValue } from './title';

export const collectionPublicOrigin = createIsomorphicFn()
  .server(() => validatePublicOrigin((env as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN))
  .client(() => browserPublicOrigin());

export function collectionPageHead(
  page: Pick<CollectionPageResult, 'id' | 'title' | 'description' | 'curator' | 'members'> & CollectionPolicyPage,
  suppliedContext?: HeadContext,
  laterPage = false,
) {
  const path = `/collections/${encodeURIComponent(page.id)}`;
  const context = suppliedContext ?? {
    origin: collectionPublicOrigin(),
    locale: getLocale(),
    path,
  };
  const policy = collectionRenderPolicy(page, laterPage);
  if (page.visibility === 'private')
    return pageHead({ title: m.not_found_heading(), robots: 'noindex, follow' }, context);
  const title = pageText(libraryTitleValue(page.title), context.locale).text;
  const imageSubject = page.members[0]?.subject;
  const cover = imageSubject?.cover;
  const variants = cover && !cover.withheld ? cover.variants : [];
  const width = variants.length
    ? [...new Set(variants.map((v) => v.width))].sort((a, b) => Math.abs(a - 1200) - Math.abs(b - 1200))[0]
    : undefined;
  const format =
    width === undefined
      ? undefined
      : (variants.find((v) => v.width === width && v.format === 'webp')?.format ??
        variants.find((v) => v.width === width)?.format);
  const image =
    cover && width && format && cover.width > 0
      ? {
          url: coverSrc(cover.media, format, width),
          width,
          height: Math.round((cover.height * width) / cover.width),
          alt: imageSubject ? pageText(libraryTitleValue(imageSubject.label), context.locale).text : title,
        }
      : undefined;
  const itemList = collectionPublicItemList(page, context, laterPage);
  const breadcrumbs = [
    { '@type': 'ListItem', position: 1, name: 'REZICS', item: context.origin },
    ...(page.curator?.handle
      ? [
          {
            '@type': 'ListItem',
            position: 2,
            name: page.curator.displayName || page.curator.handle,
            item: `${context.origin}/${context.locale}/@${encodeURIComponent(page.curator.handle)}`,
          },
        ]
      : []),
    {
      '@type': 'ListItem',
      position: page.curator?.handle ? 3 : 2,
      name: title,
      item: `${context.origin}/${context.locale}${path}`,
    },
  ];
  const description = page.description?.trim() || undefined;
  return pageHead(
    {
      title,
      ...(description ? { description } : {}),
      ...(image ? { image } : {}),
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            name: title,
            ...(description ? { description } : {}),
            url: `${context.origin}/${context.locale}${path}`,
            ...(itemList ? { mainEntity: itemList } : {}),
          },
          { '@type': 'BreadcrumbList', itemListElement: breadcrumbs },
        ],
      },
      ...(!policy.indexable ? { robots: 'noindex, follow' } : {}),
    },
    context,
  );
}

/** Build the route's public ItemList only when this collection is visited. */
export function collectionRouteHead(loaderData: CollectionPageResult, context: HeadContext) {
  const base = collectionPageHead(loaderData, context, loaderData.cursor !== undefined);
  const title = pageText(libraryTitleValue(loaderData.title), context.locale).text;
  const canonical = pageLinks(context.origin, context.locale, context.path)[0]!.href;
  const itemList =
    !('preparing' in loaderData) && collectionRenderPolicy(loaderData).completeItemList
      ? {
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: title,
          ...(loaderData.description ? { description: loaderData.description } : {}),
          url: canonical,
          itemListOrder: 'https://schema.org/ItemListOrderAscending',
          numberOfItems: loaderData.members.filter((member) => member.subject != null).length,
          itemListElement: loaderData.members
            .filter((member) => member.subject != null)
            .map((member, index) => {
              const subject = member.subject!;
              const label = pageText(libraryTitleValue(subject.label), context.locale).text;
              const itemPath = subjectHref({ id: subject.id, label }, context.locale).href;
              return {
                '@type': 'ListItem',
                position: index + 1,
                item: {
                  '@id': new URL(itemPath, context.origin).href,
                  name: label,
                },
                ...(member.note ? { description: member.note } : {}),
              };
            }),
        }
      : undefined;
  const scripts = itemList === undefined ? [] : pageHead({ title, jsonLd: itemList }, context).scripts;
  return { ...base, scripts: [...(scripts ?? []), ...(base.scripts ?? [])] };
}
