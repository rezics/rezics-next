import { notePreview } from '../reading-schedule';
import { collectionRenderPolicy, type CollectionPageResult, type CollectionPolicyPage } from './collection-load';
import { memberHref, memberLabel } from '../collection-resource';
import type { HeadContext } from '../../../shell/head';
import { validatePublicOrigin } from '../../../shell/origin';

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
    const path = memberHref(member, context.locale);
    const name = memberLabel(member, context.locale)?.text;
    if (!path || !name) return [];
    return [
      {
        '@type': 'ListItem',
        position: index + 1,
        item: { '@id': new URL(path, origin).href, name },
        ...('note' in member && member.note ? { description: notePreview(member.note) } : {}),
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
