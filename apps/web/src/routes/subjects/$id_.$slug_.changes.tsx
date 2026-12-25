import { subjectVisitReturn } from '../../features/pages/subject-visit-navigation';
import { createFileRoute, Link } from '@tanstack/react-router';
import { SubjectChangesSession } from '../../features/catalogue/subject-changes-session';
import { subjectRevisionNumber } from '../../features/catalogue/subject-changes-navigation';
import { SubjectChangesPage } from '../../features/catalogue/subject-changes-page';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/subjects/$id_/$slug_/changes')({
  validateSearch: (input: Record<string, unknown>) => ({
    via: input.revision === undefined ? subjectVisitReturn(input.via, getLocale()) : undefined,
    // The Web router serializes search values as strings. Keep invalid links separate from full history.
    ...(input.revision !== undefined ? { revision: String(subjectRevisionNumber(input.revision) ?? '') } : {}),
  }),
  staticData: { publicCache: false },
  head: () => ({ meta: [{ title: m.changes_title() }, { name: 'robots', content: 'noindex,follow' }] }),
  component: ChangesRoute,
});
function ChangesRoute() {
  const { via, revision: requested } = Route.useSearch();
  const revision = subjectRevisionNumber(requested);
  const { id } = Route.useParams();
  const locale = getLocale();
  const currentHref = `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}`;
  return (
    <div className="mx-auto w-full min-w-0 max-w-4xl space-y-3">
      {via && (
        <Link
          className="inline-flex ui-control items-center text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          to={via as never}
          state={(previous) => ({ ...previous, historyOrigin: id })}
        >
          {m.relation_public_return()}
        </Link>
      )}
      {requested !== undefined && revision === undefined ? (
        <>
          <SubjectChangesPage state={{ failure: { kind: 'invalid' } }} locale={locale} currentHref={currentHref} />
          <a
            className="inline-flex ui-control items-center text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            href="./changes"
          >
            {m.changes_return_to_changes()}
          </a>
        </>
      ) : (
        <SubjectChangesSession
          key={JSON.stringify([id, locale, via, revision])}
          id={id}
          locale={locale}
          currentHref={currentHref}
          {...(revision !== undefined ? { revision } : {})}
        />
      )}
    </div>
  );
}
