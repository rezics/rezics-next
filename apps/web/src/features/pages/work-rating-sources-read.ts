import type { KernelClient } from '@rezics/client';
import { followListQuery, getFollowList } from '../../library/follow-transport';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import type { RatingQuestion } from '../../ratings/question-contract';
import { QUESTION } from '../../ratings/question-ids';
import {
  activeWorkQuestion,
  primaryWorkQuestion,
  workRatingAssignments,
  workRealmId,
} from '../../ratings/work-sources-config';
import type { WorkRatingInput } from './work-rating-sources-actions';
import type { WorkRatingSource, WorkRatingSources } from './work-rating-sources';
import { readPreparedRatingPopulations } from './subject-rating-populations';
import { isRatingQuestion, preparedRatingReader } from './subject-ratings';

type RatingEnv = Partial<SessionEnv> & { WORK_RATING_SOURCES?: string };

async function followedRealms(client: KernelClient, authorization: string, signal: AbortSignal): Promise<string[]> {
  try {
    const page = await getFollowList(client, authorization, followListQuery(undefined, 20, 'realm'), signal);
    if (page.status !== 200 || !page.data || !('follows' in page.data)) return [];
    return page.data.follows.flatMap((edge) => {
      if (
        edge.state !== 'following' ||
        edge.targetType !== 'realm' ||
        edge.destination?.kind !== 'realm' ||
        edge.destination.realmId !== edge.targetId ||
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
  await prepareSession(request, env);
  signal.throwIfAborted();
  const authorization = viewerCredential(request);
  const reader = await preparedRatingReader(request, authorization);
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
  const ids = pressId ? [pressId, ...candidates] : candidates;
  if (ids.length) groups.set(QUESTION, ids);
  for (const id of ids) {
    const question = primaryWorkQuestion(configured, id);
    if (!question || question === QUESTION) continue;
    const group = groups.get(question) ?? [];
    group.push(id);
    groups.set(question, group);
  }
  const sources = new Map<string, WorkRatingSource>();
  const questions = new Map<string, WorkRatingSource>();
  const places = new Map<string, { id: string; name: string }>();
  const headers = authorization ? { authorization } : {};
  await Promise.all(
    [...groups].map(async ([questionId, selected]) => {
      try {
        const [metadata, populations] = await Promise.all([
          client['rating-questions']({ questionId })
            .get({ headers, fetch: { signal } })
            .catch(() => null),
          readPreparedRatingPopulations(
            client,
            request,
            { id: input.subjectId, locale: input.locale, expectedReader: reader, question: questionId, selected },
            reader,
            authorization,
          ),
        ]);
        signal.throwIfAborted();
        if (populations.result.kind !== 'ready') return;
        // These names come from authorized Realm reads, even when there are no ratings.
        if (questionId === QUESTION)
          for (const { id, name } of populations.result.value.items) places.set(id, { id, name });
        if (metadata?.status !== 200 || !isRatingQuestion(metadata.data, questionId) || metadata.data.grain !== 'work')
          return;
        const question: RatingQuestion = metadata.data;
        if (question.lifecycle?.state === 'retired') return;
        for (const item of populations.result.value.items) {
          if (question.id !== QUESTION && (question.realmId !== item.id || question.lifecycle?.state !== 'active'))
            continue;
          const answerable = activeWorkQuestion(question, item.id);
          // A disclosed question can receive its first answer. Population labels were authorized separately.
          if (item.figure.kind !== 'ready' || (!answerable && item.figure.value.count === 0)) continue;
          const figure = item.figure.value;
          if (figure.mean !== undefined && (figure.mean < question.scale.min || figure.mean > question.scale.max))
            continue;
          (questionId === QUESTION ? sources : questions).set(item.id, {
            id: item.id,
            name: item.name,
            question,
            figure,
            ...(answerable ? { answerTarget: input.subjectId } : {}),
          });
        }
      } catch {
        signal.throwIfAborted();
      }
    }),
  );
  const visible = candidates.filter((id) => sources.has(id) || questions.has(id)).slice(0, 3);
  if (pressId) visible.push(pressId);
  return {
    subjectId: input.subjectId,
    questions: visible.flatMap((id) => questions.get(id) ?? []),
    places: ids
      .filter((id) => !sources.has(id) && !questions.has(id))
      .flatMap((id) => places.get(id) ?? [])
      .slice(0, 3),
    press: pressId ? (sources.get(pressId) ?? null) : null,
    realms: visible.flatMap((id) => (id === pressId ? [] : (sources.get(id) ?? []))),
  };
}
