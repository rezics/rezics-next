import { readNativeCalendarDate } from '@rezics/filter';
import { visibleStatement } from '@rezics/distribution/catalogue';
import { gameSources } from '../../features/catalogue/game-reader/external';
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

function day(value: unknown) {
  const date = readNativeCalendarDate(value);
  if (!date?.month || !date.day || date.year < 1 || date.year > 9999) return;
  return [
    String(date.year).padStart(4, '0'),
    String(date.month).padStart(2, '0'),
    String(date.day).padStart(2, '0'),
  ].join('-');
}

/** A tag or a date alone cannot turn early access into a full launch or a translation into a pack. */
export function releaseEvidence(target: AlertTarget, rule: ReleaseRule, subject: Subject, today: string) {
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
  const stages = selected(subject, 'rezics:gameAccessStage');
  const stage = stages.length === 1 ? stages[0] : undefined;
  if (
    !stage ||
    stage.property.data_type !== 'string' ||
    !gameSources(stage).length ||
    stage.value.type !== 'value' ||
    stage.value.content !== (rule.kind === 'release' ? 'full' : 'demo')
  )
    return false;
  const starts = stage.qualifiers.filter((q) => q.property.id === 'schema:startDate');
  const ends = stage.qualifiers.filter((q) => q.property.id === 'schema:endDate');
  const published = rule.kind === 'release' ? selected(subject, 'schema:datePublished') : [];
  const start = starts.length === 1 ? starts[0] : !starts.length && published.length === 1 ? published[0] : undefined;
  const from = start?.value.type === 'value' ? day(start.value.content) : undefined;
  if (!from || from > today) return false;
  if (!ends.length) return true;
  const end = ends.length === 1 ? ends[0] : undefined;
  const until = end?.value.type === 'value' ? day(end.value.content) : undefined;
  return !!until && today <= until;
}
