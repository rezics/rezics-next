import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime';
import { EditorialContextSession } from './editorial-context-session';
import { editorialSubjectLinks } from './editorial-context-navigation';

export function EditorialContextPage({ id, subject, slug }: { id?: string; subject?: string; slug?: string }) {
  const locale = getLocale();
  return (
    <article className="mx-auto w-full max-w-4xl space-y-8">
      <PageHeading>{id ? m.editorial_title() : m.editorial_create()}</PageHeading>
      <EditorialContextSession
        {...(id ? { id } : {})}
        locale={locale}
        {...editorialSubjectLinks(locale, subject, slug)}
      />
    </article>
  );
}
