import type { ReactNode } from 'react';
import { CoverRow } from '@rezics/ui/cover-card';
import { defaultCoverRatio, type CoverRatio } from '@rezics/ui/cover';
import type { SubjectSummary } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import { workDescriptionText } from './work-description';

/** The same finite window serves touch, pointer and keyboard browsing. The heading owns the full destination. */
export function WorkShelf({
  locale,
  label,
  heading,
  ratio = defaultCoverRatio,
  children,
}: {
  locale: string;
  label: string;
  heading?: ReactNode;
  ratio?: CoverRatio;
  children: ReactNode;
}) {
  const o = { locale: locale as never };
  return (
    <CoverRow
      role="list"
      layout="discovery"
      label={label}
      heading={heading}
      ratio={ratio}
      navigation={{ previous: m.book_contents_previous_works({}, o), next: m.book_contents_next_works({}, o) }}
    >
      {children}
    </CoverRow>
  );
}

export function workDescription(description: NonNullable<SubjectSummary>['description'], title: string) {
  const sentence = workDescriptionText(description, title);
  if (!sentence || !description) return null;
  return (
    <span className="line-clamp-4 text-balance" lang={description.language} dir="auto">
      {sentence}
    </span>
  );
}
