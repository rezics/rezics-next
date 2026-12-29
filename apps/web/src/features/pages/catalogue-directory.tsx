import { CatalogueListPage, CatalogueListRows } from './catalogue-list-page';
import { CatalogueSection, type CatalogueContentProps } from './catalogue-section';
import type { RoutePageLoad } from './route';

export function CatalogueDirectory({ result, locale }: { result: RoutePageLoad; locale: string }) {
  return (
    <CatalogueSection
      directory
      result={result}
      locale={locale}
      hostHref={`/${locale}/catalogue`}
      Content={DirectoryContent}
    />
  );
}

function DirectoryContent({ page, lists, locale, directory }: CatalogueContentProps) {
  return (
    <CatalogueListPage page={page} locale={locale}>
      <CatalogueListRows lists={lists} directory={directory} />
    </CatalogueListPage>
  );
}
