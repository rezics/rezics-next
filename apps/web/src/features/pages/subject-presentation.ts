import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import type { Subject } from '../../subject/read-contract';
import { publicPublicationStatements } from './publication-statements';

type Presentation = {
  layout: 'watch' | 'episode' | 'program' | 'work' | 'profile' | 'reference';
  rating: 'primary' | 'menu' | 'none';
  library: 'primary' | 'inline' | 'secondary';
};

/** Only an unambiguous, selected assertion can promote a video. Playback and gallery roles are independent. */
function standaloneVideo(subject: Subject) {
  const property = 'rezics:videoForm';
  const statements = subject.statements?.[property];
  if (!Array.isArray(statements) || subject.resolution?.[property] === 'unresolved') return false;
  const selected = publicPublicationStatements(subject, property);
  const form = selected.length === 1 ? statements.find((row) => row === selected[0]) : undefined;
  return (
    form?.property.id === property &&
    form.property.data_type === 'string' &&
    form.rezics?.release === subject.release &&
    !form.qualifiers.length &&
    form.value.type === 'value' &&
    form.value.content === 'standalone'
  );
}

/** Placement only. The current composition, Library profile and rating question still authorize each operation. */
export function subjectPresentation(subject: Subject | undefined): Presentation {
  const type = subject?.type;
  if (subject && type === 'rezics:VideoWork' && !standaloneVideo(subject))
    return { layout: 'watch', rating: 'menu', library: 'inline' };
  if (type === 'schema:Episode') return { layout: 'episode', rating: 'none', library: 'inline' };
  if (type === 'schema:TVSeries' || type === 'schema:TVSeason')
    return { layout: 'program', rating: 'primary', library: 'primary' };
  if (type === 'schema:Person' || type === 'schema:Organization' || type === 'wd:Q95074')
    return { layout: 'profile', rating: 'none', library: 'secondary' };
  const grain = ratingTargetGrain(type);
  if (grain === 'work' || grain === 'release')
    return { layout: 'work', rating: grain === 'work' ? 'primary' : 'none', library: 'primary' };
  return { layout: 'reference', rating: 'none', library: 'secondary' };
}
