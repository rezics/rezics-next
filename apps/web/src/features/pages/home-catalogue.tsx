import { useContext } from 'react';
import { m } from '../../paraglide/messages.js';
import { OverviewContext, type Section } from './overview-context';
import { nativePageMessage, nativePageState, PageReadRetry } from './page-read-state';
import { pageText } from './shared';
import { typeListHref } from './type-list-model';
import { CatalogueListPage, CatalogueListRows, catalogueTarget } from './catalogue-list-page';
import { CatalogueSection, type CatalogueContentProps } from './catalogue-section';
import type { RoutePageLoad } from './route';

/** Keep the native Home plan and Search-owned TypeList admission, pagination and canonical destinations. */
export function HomeCatalogue({ result, locale }: { result?: RoutePageLoad | undefined; locale: string }) {
  return <CatalogueSection result={result} locale={locale} hostHref={`/${locale}`} Content={CatalogueContent} />;
}

export function CatalogueContent({ page, lists, locale, directory }: CatalogueContentProps) {
  return (
    <CatalogueListPage page={page} locale={locale}>
      <HomeRows lists={lists} directory={directory} locale={locale} />
    </CatalogueListPage>
  );
}

// A single healthy or differently failed list keeps the sections independent.
function sharedFailures(lists: CatalogueContentProps['lists'], sections: ReadonlyMap<string, Section>, locale: string) {
  const failed: { id: string; name: string; failure: Extract<Section, { ok: false }> }[] = [];
  for (const { id, title } of lists) {
    const failure = sections.get(id);
    if (!failure || failure.ok) return;
    if (failure.status === 204) continue;
    const first = failed[0]?.failure;
    if (first && (first.status !== failure.status || first.code !== failure.code)) return;
    const name = pageText(title, locale).text;
    if (!name) return;
    failed.push({ id, name, failure });
  }
  return failed.length > 1 ? failed : undefined;
}

function HomeRows({ lists, directory, locale }: Omit<CatalogueContentProps, 'page'>) {
  const overview = useContext(OverviewContext);
  const failed = !directory && overview && sharedFailures(lists, overview.sections, locale);
  if (!failed) return <CatalogueListRows lists={lists} directory={directory} />;
  const first = failed[0]!.failure;
  const state = nativePageState(first);
  const o = { locale: locale as never };
  return (
    <div data-page-read-state={state} className="space-y-2">
      <p role={state === 'preparing' ? 'status' : 'alert'} className="text-sm text-muted-foreground">
        {state === 'unavailable' ? m.home_catalogue_failed({}, o) : nativePageMessage(first, locale)}
      </p>
      <div className="flex flex-wrap items-center gap-x-2">
        {failed.map(({ id, name, failure }) => (
          <PageReadRetry
            key={JSON.stringify([id, failure])}
            failure={failure}
            href={typeListHref(locale, catalogueTarget, id)}
            label={m.home_catalogue_retry({ name }, o)}
          />
        ))}
      </div>
    </div>
  );
}
