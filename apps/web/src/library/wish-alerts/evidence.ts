import type { GuideRelease } from '../../features/catalogue/definition-guide';
import { accessOpen, readGameAccess } from '../../features/catalogue/game-reader/access';
import { calendarDay } from '../../features/catalogue/game-reader/calendar';
import { visibleStatement } from '@rezics/distribution/catalogue';
import { selectedStatements } from '../../features/catalogue/release-fidelity/model';
import type { Subject } from '../../subject/read-contract';
import type { AlertTarget, ReleaseRule } from './rules';

function selected(subject: Subject, property: string) {
  if (subject.resolution?.[property] !== undefined) return [];
  return selectedStatements(subject.statements[property]).filter(
    (row) =>
      row.property.id === property &&
      row.value.type === 'value' &&
      row.rezics?.release === subject.release &&
      visibleStatement(row),
  );
}

function matches(subject: Subject, property: string, value: string) {
  return selected(subject, property).some((row) => row.value.type === 'value' && row.value.content === value);
}

/** A tag or a date alone cannot turn early access into a full launch or a translation into a pack. */
export function releaseEvidence(
  target: AlertTarget,
  rule: ReleaseRule,
  subject: Subject,
  today: string,
  definitions?: GuideRelease,
) {
  if (rule.kind === 'language')
    return (
      subject.type === 'rezics:PackageRelease' &&
      matches(subject, 'rezics:packageKind', 'language-pack') &&
      matches(subject, 'schema:inLanguage', rule.language) &&
      (matches(subject, 'rezics:compatibleWith', target.id) || matches(subject, 'rezics:packagesWork', target.id))
    );
  if (subject.type !== 'wd:Q20631656') return false;
  if (target.type === 'wd:Q20631656' ? target.id !== subject.id : !matches(subject, 'schema:exampleOfWork', target.id))
    return false;
  if (!definitions || subject.release !== definitions.digest) return false;
  const stage = readGameAccess(subject, definitions, 'en');
  if (stage?.state !== 'published' || stage.stage !== (rule.kind === 'release' ? 'full' : 'demo')) return false;
  if (!accessOpen(stage, today)) return false;
  if (stage.start) return true;
  if (rule.kind !== 'release') return false;
  const published = selected(subject, 'schema:datePublished');
  const start = published.length === 1 ? published[0] : undefined;
  const date = start?.value.type === 'value' ? calendarDay(start.value.content, 'en') : undefined;
  return !!date && date <= today;
}
