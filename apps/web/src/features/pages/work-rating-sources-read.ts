import type { KernelClient } from '@rezics/client';
import { followListQuery, getFollowList } from '../../library/follow-transport';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import type { RatingQuestion } from '../../ratings/question-contract';
import { QUESTION } from '../../ratings/question-ids';
import { primaryWorkQuestion, workRatingAssignments, workRealmId } from '../../ratings/work-sources-config';
import type { WorkRatingInput } from './work-rating-sources-actions';
import type { WorkRatingSource, WorkRatingSources } from './work-rating-sources';
import { readPreparedRatingPopulations } from './subject-rating-populations';
import { isRatingQuestion, preparedRatingReader } from './subject-ratings';

type RatingEnv = Partial<SessionEnv> & { WORK_RATING_SOURCES?: string };

async function followedRealms(client: KernelClient, authorization: string, signal: AbortSignal): Promise<string[]> {
  try {
    const page = await getFollowList(client, authorization, followListQuery(undefined, 20, 'space'), signal);
    if (page.status !== 200 || !page.data || !('follows' in page.data)) return [];
    return page.data.follows.flatMap((edge) => {
      if (
        edge.state !== 'following' ||
        edge.targetType !== 'space' ||
        edge.destination?.kind !== 'realm' ||
        !edge.target ||
        !('id' in edge.target) ||
        edge.target.id !== edge.targetId
      )
        return [];
      const id = workRealmId(edge.destination.realmId);
      return id ? [id] : [];
    });
  } catch {
    signal.throwIfAborted();
    return [];
  }
}

/** The route and subscriptions select candidates. Native question, Realm and aggregate reads authorize display. */
export async function readFeaturedWorkRatings(
  client: KernelClient,
  request: Request,
  env: RatingEnv,
  input: WorkRatingInput,
): Promise<WorkRatingSources | null> {
  const { signal } = request;
  const signedOut = await prepareSession(request, env);
  signal.throwIfAborted();
  const authorization = signedOut ? request.headers.get('authorization') : viewerCredential(request);
  const reader = authorization ? await preparedRatingReader(request, authorization) : null;
  signal.throwIfAborted();
  if (reader !== input.expectedReader) return null;
  const configured = workRatingAssignments(env.WORK_RATING_SOURCES);
  const pressId = workRealmId(configured.press?.[input.domain]);
  const followed = authorization ? await followedRealms(client, authorization, signal) : [];
  signal.throwIfAborted();
  const candidates = [...new Set([input.realm, ...followed])]
    .filter((id): id is string => !!id && id !== pressId)
    .slice(0, 6);
  const groups = new Map<string, string[]>();
  for (const id of pressId ? [pressId, ...candidates] : candidates) {
    const question = primaryWorkQuestion(configured, id);
    if (!question) continue;
    const group = groups.get(question) ?? [];
    group.push(id);
    groups.set(question, group);
  }
  const sources = new Map<string, WorkRatingSource>();
  const headers = authorization ? { authorization } : {};
  await Promise.all(
    [...groups].map(async ([questionId, selected]) => {
      try {
        const [metadata, populations] = await Promise.all([
          client['rating-questions']({ questionId }).get({ headers, fetch: { signal } }),
          readPreparedRatingPopulations(
            client,
            request,
            { id: input.subjectId, locale: input.locale, expectedReader: reader, question: questionId, selected },
            reader,
            authorization,
          ),
        ]);
        signal.throwIfAborted();
        if (
          metadata.status !== 200 ||
          !isRatingQuestion(metadata.data, questionId) ||
          populations.result.kind !== 'ready'
        )
          return;
        const question: RatingQuestion = metadata.data;
        if (question.lifecycle?.state === 'retired') return;
        for (const item of populations.result.value.items) {
          if (question.id !== QUESTION && question.realmId !== item.id) continue;
          if (item.figure.kind !== 'ready' || item.figure.value.count === 0) continue;
          const figure = item.figure.value;
          if (figure.mean !== undefined && (figure.mean < question.scale.min || figure.mean > question.scale.max))
            continue;
          sources.set(item.id, {
            id: item.id,
            name: item.name,
            question,
            figure,
            href: `/${encodeURIComponent(input.locale)}/realms/${encodeURIComponent(item.id)}`,
          });
        }
      } catch {
        signal.throwIfAborted();
      }
    }),
  );
  return {
    subjectId: input.subjectId,
    press: pressId ? (sources.get(pressId) ?? null) : null,
    realms: candidates.flatMap((id) => sources.get(id) ?? []).slice(0, 3),
  };
}
