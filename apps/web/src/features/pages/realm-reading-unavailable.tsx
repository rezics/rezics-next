import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useLocation, type ErrorComponentProps } from '@tanstack/react-router';
import { realmReadingSelection, subjectShelfReturn } from '../../community/realm-reading-return';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ClosedErrorPage } from '../../shell/closed';
import { NotFoundPage } from '../../shell/route-state';
import { subjectHref } from '../../subject/subject-href';
import { withSubjectVisitReturn } from './subject-visit-navigation';

function useReadingRequest() {
  const location = useLocation();
  const url = new URL(location.publicHref ?? location.href, 'https://rezics.invalid');
  const locale = getLocale();
  const [, , route, id] = url.pathname.split('/');
  const realms = url.searchParams.getAll('realm');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (route !== 'subjects' || !id || !uuid.test(id) || realms.length !== 1 || !uuid.test(realms[0]!)) return;
  const shelf = subjectShelfReturn(url.searchParams.get('via'), locale, id, realms[0]);
  const previous = realmReadingSelection(shelf).compare;
  const global = subjectHref({ id, label: '' }, locale).href;
  return { shelf, previous, global: shelf ? withSubjectVisitReturn(global, shelf, locale) : global };
}

function ReadingChoices({ global, shelf, previous }: NonNullable<ReturnType<typeof useReadingRequest>>) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <a href={global} className={buttonVariants({ variant: 'outline', className: 'ui-control' })}>
        {m.subject_context_switch_global()}
      </a>
      {shelf && (
        <a className="ui-touch-target inline-flex min-h-11 items-center underline underline-offset-4" href={shelf}>
          {realmReadingSelection(shelf).node === 'works' ? m.rwreading_works() : m.realm_publication_back()}
        </a>
      )}
      {previous && (
        <a className="ui-touch-target inline-flex min-h-11 items-center underline underline-offset-4" href={previous}>
          {m.rwreading_previous()}
        </a>
      )}
    </div>
  );
}

/** Keep the native 404. The request proves neither a community's name nor a reason for refusal. */
export function RealmReadingMissing() {
  const request = useReadingRequest();
  if (!request) return <NotFoundPage />;
  return (
    <article className="mx-auto w-full max-w-2xl space-y-5 py-8">
      <h1 className="text-2xl font-semibold">{m.subject_view_unavailable()}</h1>
      <p role="status">{m.rwreading_private()}</p>
      <ReadingChoices {...request} />
    </article>
  );
}

export function SubjectReadingError({ error, reset }: ErrorComponentProps) {
  const request = useReadingRequest();
  if (!request || !(error instanceof Error) || error.name !== 'PageReadError')
    return <ClosedErrorPage error={error} reset={reset} />;
  if ('status' in error && (error.status === 401 || error.status === 403)) return <RealmReadingMissing />;
  return (
    <>
      <ClosedErrorPage error={error} reset={reset} />
      <div className="mx-auto w-full max-w-2xl">
        <ReadingChoices {...request} />
      </div>
    </>
  );
}
