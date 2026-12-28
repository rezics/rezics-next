import { readingTarget } from '@rezics/operations/resource';
import { GLOBAL_SUBJECT_CONTEXT } from '../semantic/contract/subject-values.ts';
import { readCopyWorkDisclosure } from '../semantic/index.ts';
import { readSubjectSummaryObservation, type SummaryReaderDependencies } from '../semantic/summaries.ts';
import type { PresentedMember } from './member-presentation.ts';
import { optionalSemanticFailure } from './optional-semantic.ts';

/** Optional evidence for one public scheduled chapter. A Book can hold chapters directly.
 * Only the native complete, single-work disclosure can connect an Edition to that Book. */
export async function publicReadingWork(deps: SummaryReaderDependencies, member: PresentedMember) {
  const { destination, subject, subjectId, note } = member;
  if (
    deps.actor.kind !== 'anonymous' ||
    destination?.state !== 'available' ||
    destination.context !== GLOBAL_SUBJECT_CONTEXT ||
    subject?.type !== 'schema:Chapter' ||
    subject.id !== subjectId
  )
    return;
  const assignment = readingTarget(note);
  if (!assignment || assignment.passage) return;

  try {
    return await chapterWork(deps, destination.holderId);
  } catch (error) {
    if (!optionalSemanticFailure(error)) throw error;
    return;
  }
}

async function chapterWork(deps: SummaryReaderDependencies, holderId: string) {
  const disclosure = await readCopyWorkDisclosure(deps, { identities: [holderId] });
  const relation = disclosure.results.get(holderId);
  // A holder outside the copy relation qualifies only with separate Book type evidence.
  const direct = relation?.state === 'scope';
  const workId = direct
    ? holderId
    : relation?.state === 'available' && relation.works.length === 1
      ? relation.works[0]?.id
      : undefined;
  if (!workId || (!direct && workId === holderId)) return;

  const observation = await readSubjectSummaryObservation(deps, direct ? [holderId] : [holderId, workId]);
  const holder = observation.summaries.get(holderId);
  const work = observation.summaries.get(workId);
  if (
    holder?.id !== holderId ||
    holder.type !== (direct ? 'schema:Book' : 'bf:Instance') ||
    work?.id !== workId ||
    work.type !== 'schema:Book' ||
    !(await observation.current()) ||
    !(await disclosure.current())
  )
    return;
  return workId;
}
