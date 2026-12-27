import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';

/** Display only. The fragment and the editor always use the original tag. */
export function fileDescriptionLanguage(tag: string, locale: string) {
  const name =
    tag === 'und' ? m.book_reader_language_unknown({}, { locale: locale as never }) : languageName(tag, locale);
  return name ? `${name} (${tag})` : tag;
}
