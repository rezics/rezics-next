import { useMemo } from 'react';
import { collectionReviewPath, prepareCollectionVisit } from '../../../kernel/fake/a-collection-review';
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
  const prepareFixture = useMemo(() => () => prepareCollectionVisit(kind, locale), [kind, locale]);
  return (
    <PageStory
      prepareFixture={prepareFixture}
      previewNewTabs
      visitor={member ? 'Signed In' : 'Signed Out'}
      path={collectionReviewPath(kind, query)}
    />
  );
}
