import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { AnswerSettings } from '../../community/realm-community/answer-policy';

export const answerSettings = new Map<string, AnswerSettings>();

export function globalAnswersEnabled() {
  return answerSettings.get(PAGE_GLOBAL_CONTEXT)?.mode !== 'off';
}
