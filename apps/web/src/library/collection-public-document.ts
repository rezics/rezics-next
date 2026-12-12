import { collectionRenderPolicy, type CollectionPageResult, type CollectionPolicyPage } from './collection-load';
import { pageText } from '../features/pages/shared';
import { libraryTitleValue } from './title';
import { subjectHref } from '../subject/subject-href';
import type { HeadContext } from '../shell/head';
import { validatePublicOrigin } from '../shell/origin';

type CollectionPublicPage = Pick<CollectionPageResult, 'members'> & CollectionPolicyPage;
export type CollectionPublicContext = Pick<HeadContext, 'origin' | 'locale'>;

/** Only the disclosed result can establish completeness for public metadata. */
export function collectionPublicItemList(
  page: CollectionPublicPage,
  context: CollectionPublicContext,
  laterPage = false,
) {
  if (!collectionRenderPolicy(page, laterPage).completeItemList) return null;
  const origin = validatePublicOrigin(context.origin);
  const items = page.members.flatMap((member, index) => {
    if (!member.subject) return [];
    const { id, label } = member.subject;
    const name = pageText(libraryTitleValue(label), context.locale).text;
    const path = subjectHref({ id, label: name }, context.locale).href;
    return [
      {
        '@type': 'ListItem',
        position: index + 1,
        item: { '@id': new URL(path, origin).href, name },
        ...('note' in member && member.note ? { description: member.note } : {}),
      },
    ];
  });
  return {
    '@type': 'ItemList',
    numberOfItems: items.length,
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    itemListElement: items,
  };
}
