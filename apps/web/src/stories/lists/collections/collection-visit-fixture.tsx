import { useMemo } from 'react';
import { collectionReviewPath, resetCollectionReview } from '../../../kernel/fake/a-collection-review';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

type Kind = Parameters<typeof collectionReviewPath>[0];
export function CollectionVisit({
  kind = 'media',
  member = false,
  query = '',
}: {
  kind?: Kind;
  member?: boolean;
  query?: string;
}) {
  const locale = getLocale();
  useMemo(() => resetCollectionReview(), [kind, member, query, locale]);
  return (
    <PageStory previewNewTabs visitor={member ? 'Signed In' : 'Signed Out'} path={collectionReviewPath(kind, query)} />
  );
}
