import { getRequest } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import type { RecordAudience } from '../library/record-audience';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader, type ExpectedReader } from '../session/expected-reader';
import type { OwnVoteReadback } from './own-votes/readback';
import { createOwnVoteClient } from './own-votes/transport';
import { resolveWorkQuestionVote } from './own-votes/work-question';
import type { RatingQuestion } from './question-contract';
import type { ReleaseRatingType } from './work-sources-config';

type Change = Readonly<
  { key: string } & (
    | { units: number; audience: RecordAudience; expectedRevision: number | null }
    | { units: null; expectedRevision: number }
  )
>;

export type WorkQuestionRequest = ExpectedReader & {
  releaseType?: ReleaseRatingType;
  assigned?: true;
  subjectId: string;
  realmId: string;
  questionId: string;
  meaning: string;
  revision: number;
  lifecycleRevision: number;
  scale: RatingQuestion['scale'];
  change?: Change;
};

export type WorkQuestionResult =
  | { kind: 'read' | 'acknowledged'; answer: OwnVoteReadback }
  | { kind: 'unavailable' | 'stale' | 'rejected' | 'uncertain' };

export async function handleWorkQuestionVote(data: WorkQuestionRequest): Promise<WorkQuestionResult> {
  const settings = env as Partial<SessionEnv> & { KERNEL_ORIGIN?: string; WORK_RATING_SOURCES?: string };
  const request = getRequest();
  const authorization = await prepareExpectedReader(request, settings, data);
  if (!authorization || !settings.KERNEL_ORIGIN) return { kind: 'unavailable' };
  return resolveWorkQuestionVote(
    createOwnVoteClient(settings.KERNEL_ORIGIN, authorization),
    authorization,
    settings.WORK_RATING_SOURCES,
    data,
    request.signal,
  );
}
