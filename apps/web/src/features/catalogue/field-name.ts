import { m } from '../../paraglide/messages.js';
import { LANGUAGE_PROPERTY } from '../../subject/language';

// Use a known term when a draft or recovery record has no current definition.
export function fallbackFieldName(property: string, locale: string) {
  const o = { locale: locale as never };
  if (property === LANGUAGE_PROPERTY) return m.catalogue_file_language({}, o);
  if (property === 'schema:name') return m.changes_name({}, o);
  if (property === 'schema:description') return m.changes_description({}, o);
  if (property === 'schema:url') return m.correction_url({}, o);
  return property;
}
