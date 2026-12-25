import type { SubjectRead } from '@rezics/client';
import { m } from '../../../paraglide/messages.js';
import { CandidateValue } from '../../pages/scalar-value';
import type { PageLink } from '../../pages/shared';
import { workQuantity } from '../../pages/work-quantity';
import { musicReleaseDate, type MusicReleaseFact } from './model';

/** The comparison and the destination must agree on date precision and absent target labels. */
export function EditionValue({
  statement,
  digest,
  date,
  locale,
  related,
  link,
}: {
  statement: MusicReleaseFact['statements'][number];
  digest: string;
  date: boolean;
  locale: string;
  related: SubjectRead['related'];
  link: PageLink;
}) {
  const o = { locale: locale as never };
  if (date) {
    const reading = musicReleaseDate(statement, digest, locale);
    return (
      <span data-date-kind={reading.kind}>
        {reading.kind === 'tba'
          ? m.release_fidelity_date_tba({}, o)
          : reading.kind === 'none'
            ? m.release_fidelity_date_none({}, o)
            : reading.kind === 'unknown'
              ? m.subject_value_unknown({}, o)
              : reading.text}
      </span>
    );
  }
  if (
    statement.property.data_type === 'wikibase-item' &&
    statement.value.type === 'value' &&
    typeof statement.value.content === 'string' &&
    !Object.values(related[statement.value.content]?.labels ?? {}).some(Boolean)
  )
    return <span>{m.work_parts_unresolved({}, o)}</span>;
  return (
    workQuantity(statement, locale) ?? <CandidateValue snak={statement} related={related} locale={locale} link={link} />
  );
}
