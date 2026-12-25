import { Cover, type CoverSubject, type CoverSummary } from '@rezics/ui/cover';
import { coverSrc } from '../media/cover-src';
import { subjectHref } from '../subject/subject-href';
import { pageText } from '../features/pages/shared';

/** The subject summary the kernel returns with an offer or an order, or null when the reader cannot see the subject. */
export type SubjectSummary = {
  id: string;
  types: readonly string[];
  label: { value: string; language: string } | null;
  cover: CoverSummary | null;
} | null;

export type SubjectCoverData = { subject: CoverSubject; cover: CoverSummary | null; href: string | null };

/** What the cover of a sold subject needs. A subject nobody can see still gets its frame, titled by the offer. */
export function subjectCover(
  locale: string,
  targetSubjectId: string,
  fallbackTitle: string,
  summary: SubjectSummary,
): SubjectCoverData {
  const id = summary?.id ?? targetSubjectId;
  const title = summary?.label
    ? pageText({ [summary.label.language]: summary.label.value }, locale, summary.label.language).text || fallbackTitle
    : fallbackTitle;
  return {
    subject: { id, title, types: summary?.types ?? [] },
    cover: summary?.cover ?? null,
    href: summary ? subjectHref({ id, label: title }, locale).href : null,
  };
}

/** Subject navigation stays separate from the cover's suitability control. */
export function SubjectCover({ data, size = 'xs' }: { data: SubjectCoverData; size?: 'xs' | 'sm' }) {
  return <Cover subject={data.subject} cover={data.cover} size={size} src={coverSrc} priority decorative />;
}
