import type { SubjectRead } from '@rezics/client';
import { pageText } from '../pages/shared';
import { originalLanguage } from '../../subject/language';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { subjectRevisionHref } from './subject-changes-navigation';

/** Keep unsent sibling edits in place. The destination admits a fresh reading for this visitor. */
export function ProposalOutcomeLink({
  subject,
  revision,
  locale,
}: {
  subject: SubjectRead['subject'];
  revision: number;
  locale: string;
}) {
  const { id } = subject;
  const title = pageText(subject.labels, locale, originalLanguage(subject));
  const href = subjectRevisionHref({ id, title, href: subjectHref({ id, label: title.text }, locale).href }, locale, {
    id,
    revision,
  });
  if (!href) return null;
  const o = { locale: locale as never };
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex ui-touch-target min-h-9 items-center text-sm text-primary underline underline-offset-4"
    >
      {m.correction_outcome({ revision: String(revision) }, o)}
      <span className="sr-only"> {m.catalogue_context_new_tab({}, o)}</span>
    </a>
  );
}
