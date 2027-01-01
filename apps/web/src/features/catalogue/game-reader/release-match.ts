import type { KernelClient } from '@rezics/client';
import { visibleStatement } from '@rezics/distribution/catalogue';
import type { Subject } from '../../../subject/read-contract';
import { fetchGuideRelease, type GuideRelease } from '../definition-guide';
import { selectedStatements } from '../release-fidelity/model';
import { accessOpen, readGameAccess } from './access';
import { calendarDay } from './calendar';

export type ReleaseRule = { kind: 'release' | 'demo' } | { kind: 'language'; language: string };
type ReleaseTarget = Pick<Subject, 'id' | 'type' | 'release'>;

/** Use one pinned definition for the candidate window and its final disclosure check. */
export async function prepareReleaseMatch(
  client: KernelClient,
  target: ReleaseTarget,
  rule: ReleaseRule,
  signal: AbortSignal,
) {
  const definitions =
    rule.kind === 'language' ? undefined : await fetchGuideRelease(client, target.release, {}, signal);
  return (subject: Subject, today: string) =>
    subject.release === target.release && releaseEvidence(target, rule, subject, today, definitions);
}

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
function releaseEvidence(
  target: ReleaseTarget,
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
