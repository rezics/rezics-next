import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { RealmAuthorSearchPage } from '../search/realm-author-search';
import { parseRealmAuthor } from '../search/realm-author';

export const Route = createFileRoute('/search_/realm-author')({
  staticData: { publicCache: false },
  validateSearch: v.objectWithRest({}, v.unknown()),
  component: RealmAuthorRoute,
});

function RealmAuthorRoute() {
  const locale = getLocale();
  const parsed = parseRealmAuthor(Route.useSearch());
  const session = useSession();
  return (
    <RealmAuthorSearchPage key={JSON.stringify([locale, parsed])} locale={locale} parsed={parsed} session={session} />
  );
}
