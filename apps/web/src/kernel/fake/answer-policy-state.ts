import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { AnswerSettings } from '../../community/realm-community/answer-policy';

export const answerSettings = new Map<string, AnswerSettings>();

export function globalAnswersEnabled(question = true) {
  const mode = answerSettings.get(PAGE_GLOBAL_CONTEXT)?.mode ?? 'questions';
  return mode === 'discussions' || (question && mode === 'questions');
}
