import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { candidateContext } from '../pages/visit-host-port';
import { CorrectionChoice } from './correction-context';
import type { LiteraryVisitInput } from './literary-current-visit';

/** Refusal happens before the editor, its advice and candidate work mount. */
export function LiteraryCurrentVisitAdmission({
  input,
  locale,
  globalHref,
  children,
}: {
  input: LiteraryVisitInput;
  locale: string;
  globalHref: string;
  children: ReactNode;
}) {
  if (input.kind === 'direct' || (input.kind === 'visit' && input.visit.context === candidateContext)) return children;
  const o = { locale: locale as never };
  const visit = input.kind === 'visit' ? input.visit : undefined;
  return (
    <CorrectionChoice
      locale={locale}
      context={visit?.context}
      realm={visit?.realm}
      kind={
        visit
          ? visit.type === 'schema:Book'
            ? m.literary_reader_title({}, o)
            : m.work_franchise_kind_book_series({}, o)
          : undefined
      }
      title={m.correction_title({}, o)}
      message={visit ? m.literary_visit_global_only({}, o) : m.literary_visit_invalid({}, o)}
      back={visit ? { href: visit.source, label: m.literary_visit_return({}, o) } : undefined}
      global={{ href: globalHref, label: m.literary_visit_global({}, o) }}
    />
  );
}
