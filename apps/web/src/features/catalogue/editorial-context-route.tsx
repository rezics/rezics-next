import { getLocale } from '../../paraglide/runtime';
import { ContextReturnLink } from '../contexts/return-link';
import { EditorialContextSession } from './editorial-context-session';
import { editorialSubjectLinks } from './editorial-context-navigation';

export function EditorialContextPage({ id, ...search }: { id?: string; subject?: string; slug?: string }) {
  const locale = getLocale();
  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <ContextReturnLink locale={locale} {...search} />
      <article className="mx-auto w-full max-w-4xl space-y-8">
        <EditorialContextSession
          standalone
          {...(id ? { id } : {})}
          locale={locale}
          {...editorialSubjectLinks(locale, search.subject, search.slug)}
        />
      </article>
    </div>
  );
}
