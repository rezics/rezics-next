import { PageData } from './data';
import { TypeList } from './type-list';
import { SubjectLink, subjectPageMessages } from './route-support';
import { CatalogueSection, type CatalogueContentProps, type CatalogueListProps } from './catalogue-section';
import type { RoutePageLoad } from './route';

/** Keep the native Home plan and Search-owned TypeList admission, pagination and canonical destinations. */
export function HomeCatalogue({ result, locale }: { result?: RoutePageLoad | undefined; locale: string }) {
  return <CatalogueLists result={result} locale={locale} hostHref={`/${locale}`} />;
}

export function CatalogueLists(props: CatalogueListProps) {
  return <CatalogueSection {...props} Content={CatalogueContent} />;
}

export function CatalogueContent({ page, lists, locale, directory }: CatalogueContentProps) {
  return (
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
        <TypeList key={props.id as string} {...props} directory={directory} />
      ))}
    </PageData>
  );
}
