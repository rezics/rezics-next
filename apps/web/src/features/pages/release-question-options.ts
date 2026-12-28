import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import type { ReleaseQuestionPage, ReleaseQuestionRequest } from '../../ratings/release-question-options.server';
import { workRealmId } from '../../ratings/work-sources-config';
import { validExpectedReader } from '../../session/expected-reader';
import { QUESTION_CURSOR_LIMIT } from './home-feed-questions';

export const readReleaseQuestions = createServerFn({ method: 'POST' })
  .validator((input: ReleaseQuestionRequest) => {
    if (
      !validExpectedReader(input) ||
      !workRealmId(input.realmId) ||
      typeof input.prefix !== 'string' ||
      input.prefix.length > 128 ||
      input.prefix.includes('\0') ||
      [...input.prefix].length > 64 ||
      [...input.prefix.normalize('NFKC')].length > 64 ||
      (input.cursor !== null &&
        (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > QUESTION_CURSOR_LIMIT))
    )
      throw new Error('Invalid release question selection');
    return input;
  })
  .handler(async ({ data }): Promise<ReleaseQuestionPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { loadReleaseQuestions } = await import('../../ratings/release-question-options.server');
    return loadReleaseQuestions(data);
  });
