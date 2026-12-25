import { useCallback } from 'react';
import { prepareGameShowcase } from '../../kernel/fake/game-showcase';
import { game, gameSparse, gameSummary } from '../../kernel/fixtures/game-showcase';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectHref } from '../../subject/subject-href';
import { PageStory } from '../page';

/** The anonymous work route shared by the reading and review examples. */
export function GameOverviewStory({ sparse = false }: { sparse?: boolean }) {
  const id = sparse ? gameSparse.id : game.id;
  const locale = getLocale();
  const prepareFixture = useCallback(() => prepareGameShowcase(sparse ? 'sparse' : 'small-community'), [sparse]);
  return (
    <PageStory
      visitor="Signed Out"
      credentialMode="anonymous"
      path={subjectHref({ id, label: gameSummary(id, locale).label.value }, locale).href}
      prepareFixture={prepareFixture}
      ratingsFixture={sparse ? 'subject-ratings-empty' : 'subject-ratings-global'}
    />
  );
}
