import { PageReadState } from './page-read-state';
import { m } from '../../paraglide/messages.js';
import { searchOverlayHref } from '../../search/search-overlay-address';
import { PageData } from './data';
import type { RoutePageLoad } from './route';
import { isRecord } from './shared';
import { TypeList } from './type-list';
import { SubjectLink, subjectPageMessages } from './route-support';

/** Keep the native Home plan and Search-owned TypeList admission, pagination and canonical destinations. */
export function HomeCatalogue({ result, locale }: { result?: RoutePageLoad | undefined; locale: string }) {
  return <CatalogueLists result={result} locale={locale} hostHref={`/${locale}`} />;
}

/** The public list definitions belong to Home, even when another page hosts them. */
export function CatalogueLists({
  result,
  locale,
  hostHref,
}: {
  result?: RoutePageLoad | undefined;
  locale: string;
  hostHref: string;
}) {
  const o = { locale: locale as never };
  const page = result?.kind === 'page' ? result.page : undefined;
  // These are the route's top-level catalogue slots, never a local search or imported seed manifest.
  const lists =
    page?.document.content.flatMap((node) =>
      isRecord(node) && node.type === 'TypeList' && isRecord(node.props) ? [node.props] : [],
    ) ?? [];
  const failure =
    result?.kind === 'rejected' || result?.kind === 'unavailable' || result?.kind === 'preparing' ? result : undefined;
  return (
    <section aria-labelledby="home-catalogue" className="min-w-0 space-y-5 border-t border-border pt-6">
      <h2 id="home-catalogue" className="text-xl font-semibold sm:text-2xl">
        {m.home_catalogue({}, o)}
      </h2>
      {page && lists.length ? (
        <PageData
          locale={locale}
          subject={page.subject ?? null}
          document={page.document}
          reads={page.reads}
          messages={subjectPageMessages(locale)}
          link={SubjectLink}
          listTarget={{ route: '/' }}
          pageTarget={{ route: '/' }}
        >
          {lists.map((props) => (
            <TypeList key={props.id as string} {...props} />
          ))}
        </PageData>
      ) : (
        <div
          role={failure?.kind === 'preparing' ? 'status' : failure ? 'alert' : 'status'}
          data-home-catalogue-state={result?.kind ?? 'missing'}
          data-response-status={failure?.status ?? ''}
          data-response-code={failure?.code ?? ''}
          className="space-y-2"
        >
          {failure ? (
            <PageReadState key={JSON.stringify(failure)} failure={failure} locale={locale} href={hostHref} />
          ) : result?.kind === 'missing' ? (
            <p>{m.not_found_heading({}, o)}</p>
          ) : null}
        </div>
      )}
      <a
        href={searchOverlayHref(hostHref)}
        className="inline-flex min-h-11 max-w-full items-center whitespace-normal text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
      >
        {m.search_heading({}, o)}
      </a>
    </section>
  );
}

/** Stable public identity for the Home TypeList reads; private Library facts never enter this cache key. */
export function homeCatalogueObservation(result?: RoutePageLoad): string {
  if (result?.kind !== 'page') return JSON.stringify(['home-catalogue', result ?? { kind: 'missing' }]);
  const lists = result.page.document.content.flatMap((node) =>
    isRecord(node) && node.type === 'TypeList' && isRecord(node.props) && typeof node.props.id === 'string'
      ? [node.props.id]
      : [],
  );
  return JSON.stringify([
    result.page.route,
    result.page.profile,
    result.page.template,
    lists.map((id) => {
      const read = result.page.reads[id];
      const body = read?.body;
      const subjects = isRecord(body) && Array.isArray(body.subjects) ? body.subjects : [];
      return [
        id,
        read?.status ?? null,
        subjects.map((subject) =>
          isRecord(subject)
            ? [
                subject.id ?? null,
                subject.type ?? null,
                isRecord(subject.summary) ? subject.summary.creativeWork : null,
              ]
            : null,
        ),
      ];
    }),
  ]);
}
