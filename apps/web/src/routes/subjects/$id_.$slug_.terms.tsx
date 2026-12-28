import { createFileRoute, useLocation } from '@tanstack/react-router';
import { SubjectTermsVisit } from '../../features/catalogue/subject-terms-session';
import { subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/subjects/$id_/$slug_/terms')({
  staticData: { publicCache: false },
  validateSearch: (input: Record<string, unknown>) => ({
    via: subjectVisitReturn(input.via, getLocale()),
    returnToChanges: input.returnTo === 'changes' ? true : undefined,
  }),
  head: () => ({ meta: [{ title: m.catalogue_terms_title() }, { name: 'robots', content: 'noindex,nofollow' }] }),
  component: TermsRoute,
});

function TermsRoute() {
  const { id, slug } = Route.useParams();
  const { returnToChanges, via } = Route.useSearch();
  const locale = getLocale();
  const location = useLocation();
  return (
    <SubjectTermsVisit
      id={id}
      slug={slug}
      locale={locale}
      location={location}
      returnToChanges={returnToChanges}
      via={via}
    />
  );
}
