import type { KernelClient } from '@rezics/client';
import { followListQuery, getFollowList } from '../../library/follow-transport';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential } from '../../session/request';
import { readQuestionDirectory } from './home-feed-questions';
import { QUESTION } from '../../ratings/question-ids';
import {
  activeWorkQuestion,
  primaryWorkQuestion,
  workRatingAssignments,
  workRealmId,
} from '../../ratings/work-sources-config';
import type { WorkRatingInput } from './work-rating-sources-actions';
import type { WorkRatingSources } from './work-rating-sources';
import { readPreparedRatingPopulations } from './subject-rating-populations';
import { isRatingQuestion, preparedRatingReader } from './subject-ratings';

type RatingEnv = Partial<SessionEnv> & { WORK_RATING_SOURCES?: string };

export async function followedRealmPage(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
  cursor?: string,
) {
  try {
    const page = await getFollowList(client, authorization, followListQuery(cursor, 20, 'realm'), signal);
    if (page.status !== 200 || !page.data || !('follows' in page.data) || page.data.follows.length > 20) return null;
    const ids = page.data.follows.flatMap((edge) => {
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
    return { ids: [...new Set(ids)], next: page.data.next ?? null };
  } catch {
    signal.throwIfAborted();
    return null;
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
  const sources: WorkRatingSources = { subjectId: input.subjectId };
  const headers = authorization ? { authorization } : {};
  const population = async (id: string, question: string) => {
    const { result } = await readPreparedRatingPopulations(
      client,
      request,
      { id: input.subjectId, locale: input.locale, expectedReader: reader, question, selected: [id] },
      reader,
      authorization,
    );
    return result.kind === 'ready' ? result.value.items.find((item) => item.id === id) : undefined;
  };

  async function context(id: string) {
    const [item, definition] = await Promise.all([
      population(id, QUESTION),
      client['rating-questions']({ questionId: QUESTION })
        .get({ headers, fetch: { signal } })
        .catch(() => null),
    ]);
    if (!item) return;
    sources.place = { id, name: item.name };
    if (
      item.figure.kind !== 'ready' ||
      !item.figure.value.count ||
      definition?.status !== 200 ||
      !isRatingQuestion(definition.data) ||
      definition.data.grain !== 'work' ||
      definition.data.lifecycle?.state === 'retired'
    )
      return;
    sources.contextual = { id, name: item.name, figure: item.figure.value, question: definition.data };
  }

  async function invitation() {
    // Sample a bounded source window before hydration. The Reviews directory owns complete discovery.
    const followed = authorization && !input.realm ? await followedRealmPage(client, authorization, signal) : null;
    const pool = input.realm ? [input.realm] : [...new Set([...(followed?.ids ?? []), ...(pressId ? [pressId] : [])])];
    const position = input.draw * pool.length;
    const id = pool[Math.floor(position)];
    if (!id) return;
    const assigned = primaryWorkQuestion(configured, id);
    if (!assigned) return;
    const pick = async () => {
      if (assigned !== QUESTION) {
        const definition = await client['rating-questions']({ questionId: assigned }).get({
          headers,
          fetch: { signal },
        });
        return definition.status === 200 && isRatingQuestion(definition.data, assigned) ? definition.data : undefined;
      }
      const result = await readQuestionDirectory(client, undefined, authorization ?? undefined, signal, id, {
        grain: 'work',
      });
      if (result.status !== 'ready') return;
      const available = result.page.ratingQuestions.filter((row) => activeWorkQuestion(row, id));
      return available[Math.floor((position % 1) * available.length)];
    };
    const question = await pick();
    if (!question || !activeWorkQuestion(question, id)) return;
    const item = await population(id, question.id);
    if (item?.figure.kind !== 'ready') return;
    const figure = item.figure.value;
    if (figure.mean !== undefined && (figure.mean < question.scale.min || figure.mean > question.scale.max)) return;
    sources.prompt = {
      id,
      name: item.name,
      question,
      figure,
      answerTarget: input.subjectId,
      ...(assigned !== QUESTION ? { assigned: true } : {}),
    };
  }
  await Promise.all([
    input.realm ? context(input.realm) : undefined,
    invitation().catch(() => signal.throwIfAborted()),
  ]);
  signal.throwIfAborted();
  return sources;
}
