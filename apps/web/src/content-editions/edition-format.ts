import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { EditionSubjectIdentity } from './contract';

export function editionSubjectName(subject?: EditionSubjectIdentity | null): string {
  if (subject?.kind === 'available') return subject.label.value;
  if (subject?.kind === 'withheld') return m.edition_identity_withheld();
  if (subject?.kind === 'missing') return m.edition_identity_missing();
  return m.edition_identity_unavailable();
}

export function editionRevisionDate(value?: string | null): string {
  return value
    ? new Intl.DateTimeFormat(getLocale(), {
        dateStyle: 'long',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(value)) + ' UTC'
    : m.edition_identity_date_missing();
}
