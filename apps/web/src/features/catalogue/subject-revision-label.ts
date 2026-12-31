import { m } from '../../paraglide/messages.js';
import { languageName } from '../../subject/language';
import type { RevisionRow } from './subject-changes';
import type { TermField } from './subject-terms';

export function termFieldLabels(entry: { field: TermField; languages: string[] }, locale: string, compact = false) {
  const o = { locale: locale as never };
  const field =
    entry.field === 'labels'
      ? m.changes_name({}, o)
      : entry.field === 'descriptions'
        ? m.changes_description({}, o)
        : m.changes_aliases({}, o);
  const tags = compact ? entry.languages.slice(0, 3) : entry.languages;
  const names = tags.map((tag) => languageName(tag, locale) ?? m.subject_value_unlabelled({}, o));
  if (tags.length < entry.languages.length) names.push('+' + (entry.languages.length - tags.length));
  return { field, languages: names.join(' · ') };
}

export function revisionLabel({ kind, terms }: RevisionRow, locale: string, separator = ' / ') {
  const o = { locale: locale as never };
  switch (kind) {
    case 'terms':
      if (!terms?.length) return m.changes_terms_kind({}, o);
      return terms
        .map((entry) => {
          const { field, languages } = termFieldLabels(entry, locale, true);
          return field + ' · ' + languages;
        })
        .join(separator);
    case 'propose':
      return m.changes_proposal({}, o);
    case 'accept':
      return m.changes_acceptance({}, o);
    case 'reject':
      return m.changes_rejection({}, o);
    case 'adopt':
      return m.changes_adoption({}, o);
    default:
      return m.changes_recorded({}, o);
  }
}
