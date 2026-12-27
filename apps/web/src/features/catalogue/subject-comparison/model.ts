import type { Release } from '@rezics/definitions/contract';
import { timePresentation } from '../../../subject/time-presentation';
import type { Related, Subject } from '../../../subject/read-contract';
import type { pageText } from '../../pages/reading-values';
import { detailFieldLabel } from '../../pages/subject-encyclopedia';
import { creditLabel } from '../credit-fields';
import { workRoles } from '../work-roles';
import { projectRecord, type ComparisonLabels } from './projection';

export { subjectId } from './address';
export type { ComparisonAddress, ComparisonRecord, Fact, Pair } from './projection';

export const comparisonLabels: ComparisonLabels = {
  detailFieldLabel,
  creditLabel,
  workRole: (id, content, locale) => workRoles(id, locale)?.find((role) => role.value === content)?.label,
  time: timePresentation,
};

export function comparisonRecord(
  subject: Subject,
  related: Related,
  type: ReturnType<typeof pageText>,
  locale: string,
  definitions?: Release['properties'],
) {
  return projectRecord(comparisonLabels, subject, related, type, locale, definitions);
}
