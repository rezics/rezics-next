import { spyOn } from 'bun:test';
import type { QueryClient } from '@tanstack/react-query';
import type { CurrentReviewVote } from '../../src/threads/review-vote';

/** Keep the real reader lease and query lifetime. Defer only the private answer for the mounted work. */
export async function deferReviewRatings(client: QueryClient, subjectId: string | undefined) {
  const voteReads: { subjectId: string; work: PromiseWithResolvers<CurrentReviewVote | null> }[] = [];
  if (!subjectId) return { voteReads, restore() {} };

  const { personalRead } = await import('../../src/kernel/query');
  const exposure = await import('../../src/kernel/exposure');
  const personal = await import('../../src/features/pages/subject-personal-reader');
  const { standardRatingQuestion } = await import('../../src/kernel/fake/ratings');
  const { subjectRatingQuery } = await import('../../src/features/pages/subject-queries');
  const { failedRatingSources } = await import('../../src/features/pages/subject-ratings');
  const previousEnabled = personalRead.enabled;
  Object.assign(personalRead, { enabled: true });
  const admission = spyOn(exposure, 'useOperationAdmission').mockReturnValue('available');
  client.setQueryData(subjectRatingQuery(subjectId, 'en', 'question').queryKey, {
    ...failedRatingSources(),
    question: { kind: 'ready', value: standardRatingQuestion },
  });
  const useReader = personal.useSubjectPersonalReader;
  const readVote = spyOn(personal, 'useSubjectPersonalReader').mockImplementation((input) =>
    useReader({
      ...input,
      transport: {
        readReader: () => new Promise(() => {}),
        async readOwnRating({ id, expectedReader }, signal) {
          await Promise.resolve();
          signal?.throwIfAborted();
          const work = Promise.withResolvers<CurrentReviewVote | null>();
          voteReads.push({ subjectId: id, work });
          const vote = await work.promise;
          return vote
            ? { kind: 'ready', reader: expectedReader, units: vote.units, revision: vote.revision, audience: 'private' }
            : { kind: 'ready', reader: expectedReader, units: null };
        },
      },
    }),
  );
  return {
    voteReads,
    restore() {
      readVote.mockRestore();
      admission.mockRestore();
      Object.assign(personalRead, { enabled: previousEnabled });
    },
  };
}
