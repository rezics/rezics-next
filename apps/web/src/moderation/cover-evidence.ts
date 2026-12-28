import { usableCoverVariants, type CoverSummary } from '@rezics/ui/cover';
import { coverSrc, validVariant } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import type { ReportEntry } from '../report/content-actions';
import type { Subject } from '../subject/read-contract';

/** Bind the report to the admitted image on this Subject, even if its bytes fail to load. */
export function catalogueCoverReport(
  subject: Pick<Subject, 'id' | 'statements'>,
  cover: CoverSummary | null | undefined,
): ReportEntry | undefined {
  if (!cover || cover.withheld) return;
  const matches = subject.statements['schema:image']?.filter(
    (statement) =>
      statement.property.data_type === 'media' &&
      statement.value.type === 'value' &&
      statement.value.content === cover.media,
  );
  // A representative Edition may supply a Work's appearance. Require an image on this exact Subject.
  if (matches?.length !== 1) return;

  const statement = matches[0]!;
  const renditions = usableCoverVariants(cover.variants)
    .filter(({ format, width }) => validVariant(`${format}-${width}`))
    .map(({ format, width }) => coverSrc(cover.media, format, width));
  const source = cover.credit?.via?.url;
  const evidence = [
    'Incorrect catalogue cover',
    `Subject: ${subject.id}`,
    `Cover media: ${cover.media}`,
    `Image statement: ${statement.id}`,
    ...(source ? [`Published cover attribution: ${source}`] : []),
    ...(renditions.length ? [`Published renditions: ${renditions.join(', ')}`] : []),
  ].join('\n');

  return {
    title: m.report_cover_action(),
    description: m.report_cover_description(),
    detailsHint: m.report_cover_details_hint(),
    evidence,
  };
}
