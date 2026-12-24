import { getLocale } from '../../paraglide/runtime';
import { EditorialContextSession } from './editorial-context-session';
import { editorialSubjectLinks } from './editorial-context-navigation';

export function EditorialContextPage({ id, subject, slug }: { id?: string; subject?: string; slug?: string }) {
  const locale = getLocale();
  return (
    <article className="mx-auto w-full max-w-4xl space-y-8">
      <EditorialContextSession
        standalone
        {...(id ? { id } : {})}
        locale={locale}
        {...editorialSubjectLinks(locale, subject, slug)}
      />
    </article>
  );
}
