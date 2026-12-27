import type { ReactNode } from 'react';
import { CoverRow } from '@rezics/ui/cover-card';
import { defaultCoverRatio, type CoverRatio } from '@rezics/ui/cover';
import type { SubjectSummary } from '../../media/summary';
import { m } from '../../paraglide/messages.js';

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

/** Show the opening sentence in its own language. Do not substitute an excerpt from the work or the About Post. */
function workDescriptionText(description: NonNullable<SubjectSummary>['description'], title: string) {
  if (typeof description?.value !== 'string' || typeof description.language !== 'string') return;
  const sentence = sentences.segment(description.value.trim()).containing(0)?.segment.trim();
  if (sentence && sentence !== title.trim()) return sentence;
}

/** A short edition clue can sit next to the reading status without turning a prompt into a synopsis. */
export function editionDescriptionLabel(description: NonNullable<SubjectSummary>['description'], title: string) {
  const sentence = workDescriptionText(description, title);
  return sentence && sentence.length <= 60 ? sentence.replace(/[.。]$/u, '') : undefined;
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

const sentences = new Intl.Segmenter(undefined, { granularity: 'sentence' });
