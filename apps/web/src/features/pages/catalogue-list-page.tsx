import type { ReactNode } from 'react';
import type { CatalogueContentProps } from './catalogue-section';
import { PageData } from './data';
import { SubjectLink, subjectPageMessages } from './route-support';
import { TypeList } from './type-list';

// Directory rows keep the native Home list address, even when the host retry points to /catalogue.
export const catalogueTarget = { route: '/' };

export function CatalogueListPage({
  page,
  locale,
  children,
}: Pick<CatalogueContentProps, 'page' | 'locale'> & { children: ReactNode }) {
  return (
    <PageData
      locale={locale}
      subject={page.subject ?? null}
      document={page.document}
      reads={page.reads}
      messages={subjectPageMessages(locale)}
      link={SubjectLink}
      listTarget={catalogueTarget}
      pageTarget={catalogueTarget}
    >
      {children}
    </PageData>
  );
}

export function CatalogueListRows({ lists, directory }: Pick<CatalogueContentProps, 'lists' | 'directory'>) {
  return lists.map((props) => <TypeList key={props.id} {...props} directory={directory} />);
}
