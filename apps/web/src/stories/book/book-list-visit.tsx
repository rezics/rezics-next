import { useLayoutEffect, useMemo } from 'react';
import { selectBookListReview, type BookListScenario } from '../../kernel/fake/a-collection-review';
import { getLocale } from '../../paraglide/runtime.js';
import { PageStory } from '../page';

/** The actual entry, Search, Subject and Library routes share one router for the whole visit. */
export function BookListVisit({
  path = '/books?view=catalogue',
  member = false,
  scenario = 'ready',
}: {
  path?: string;
  member?: boolean;
  scenario?: BookListScenario;
}) {
  const locale = getLocale();
  useMemo(() => selectBookListReview(scenario), [scenario, locale, member, path]);
  useLayoutEffect(() => {
    selectBookListReview(scenario, false);
    return () => {
      selectBookListReview(undefined, false);
    };
  }, [scenario, locale, member, path]);
  return <PageStory previewNewTabs visitor={member ? 'Signed In' : 'Signed Out'} path={path} />;
}
