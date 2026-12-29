import { visibleStatement } from '@rezics/distribution/catalogue';
import { usableCoverVariants } from '@rezics/ui/cover';
import { coverSrc, validVariant } from '../../media/cover-src';
import type { SubjectSummary } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { ReportEntry } from '../../report/content-actions';
import type { Subject } from '../../subject/read-contract';

/** Bind the report to the admitted image on this Subject, even if its bytes fail to load. */
export function catalogueCoverReport(
  subject: Pick<Subject, 'id' | 'resolution' | 'statements'>,
  summary: SubjectSummary | undefined,
): ReportEntry | undefined {
  if (!summary || summary.id !== subject.id || subject.resolution?.['schema:image']) return;
  const { cover } = summary;
  if (!cover?.media || cover.withheld) return;

  // Native pins a crop when covers compete or the image has qualifiers. A representative
  // Edition can also supply the appearance, so a missing pin match cannot fall back to a file.
  let statement: string | undefined;
  for (const row of subject.statements['schema:image'] ?? []) {
    if (
      (cover.statement !== undefined && row.id !== cover.statement) ||
      row.property.id !== 'schema:image' ||
      row.property.data_type !== 'media' ||
      row.value.type !== 'value' ||
      !visibleStatement(row)
    )
      continue;
    const roles = row.qualifiers.filter((part) => part.property.id === 'rezics:imageRole');
    const role = roles[0];
    if (
      roles.length > 1 ||
      (role && (role.property.data_type !== 'string' || role.value.type !== 'value' || role.value.content !== 'cover'))
    )
      continue;
    if (
      statement ||
      !row.id ||
      row.value.content !== cover.media ||
      (cover.statement === undefined && row.qualifiers.length)
    )
      return;
    statement = row.id;
  }
  if (!statement) return;

  const variants = usableCoverVariants(cover.variants);
  if (!variants.length) return;
  const renditions = variants
    .filter(({ format, width }) => validVariant(`${format}-${width}`))
    .map(({ format, width }) => coverSrc(cover.media, format, width));
  const source = cover.credit?.via?.url;
  const evidence = [
    'Incorrect catalogue cover',
    `Subject: ${subject.id}`,
    `Cover media: ${cover.media}`,
    `Image statement: ${statement}`,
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
