import type { KernelClient, WorkQuestionDirectory } from '@rezics/client';
import { RealmQuestionSchema } from '@rezics/client/question-management-schemas';
import { Value } from 'typebox/value';
import * as v from 'valibot';
import { formatMyRealmsCurrent } from '../../community/my-realms-native';
import type { RatingQuestion } from '../../ratings/question-contract';
import { activeWorkQuestion, workRealmId } from '../../ratings/work-sources-config';
import { HOME_QUESTION_LIMIT, QUESTION_CURSOR_LIMIT } from './home-feed-questions';
import { isPopulationAddress } from './rating-population-value';
import { POPULATION_LIMIT, REALM_TITLE_LIMIT } from './rating-realm-labels';
import { readHomeRealm, realmIntroduction } from './realm-lookup';

export type CommunityChoice = {
  id: string;
  name: string;
  address?: string | null;
  introduction?: string;
  media?: boolean;
};
export type WorkQuestionChoice = { question: RatingQuestion; community: CommunityChoice };

const uuid = v.pipe(v.string(), v.uuid());
const communityId = v.pipe(
  uuid,
  v.check((id) => !!workRealmId(id)),
);
const title = v.pipe(
  v.string(),
  v.maxCodePoints(REALM_TITLE_LIMIT),
  v.check((text) => !!text.trim()),
);
const address = v.nullable(v.pipe(v.string(), v.check(isPopulationAddress)));
const label = v.strictObject({
  id: communityId,
  title,
  address,
  summary: v.pipe(v.string(), v.maxCodePoints(160)),
});
const labels = v.strictObject({ realms: v.pipe(v.array(label), v.maxLength(POPULATION_LIMIT)) });
const question = v.custom<WorkQuestionDirectory['rows'][number]['question']>((value) => {
  const schema = RealmQuestionSchema();
  return Value.Check(schema, value) && value.grain === 'work' && value.lifecycle.state === 'active';
});
const directory = v.strictObject({
  rows: v.pipe(v.array(v.strictObject({ question, community: label })), v.maxLength(HOME_QUESTION_LIMIT)),
  next: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(QUESTION_CURSOR_LIMIT))),
});

export function communityChoice(value: {
  id: string;
  title: string;
  address: string | null;
  summary?: string;
}): CommunityChoice {
  return {
    id: v.parse(communityId, value.id),
    name: v.parse(title, value.title),
    address: v.parse(address, value.address),
    ...realmIntroduction(value.summary),
  };
}

function options(authorization: string | null, signal: AbortSignal) {
  signal.throwIfAborted();
  return {
    ...(authorization ? { headers: { authorization } } : {}),
    fetch: { signal, cache: 'no-store' as const, redirect: 'manual' as const },
  };
}

/** A source label travels with its definition. A valid question from a different
 * community, a duplicated definition or a repeated cursor invalidates the page. */
export async function workQuestionPage(
  client: KernelClient,
  authorization: string | null,
  signal: AbortSignal,
  { prefix, cursor }: { prefix: string; cursor: string | null },
) {
  const result = await client['rating-questions'].work.get({
    query: { limit: HOME_QUESTION_LIMIT, ...(prefix ? { prefix } : {}), ...(cursor ? { cursor } : {}) },
    ...options(authorization, signal),
  });
  signal.throwIfAborted();
  if (result.status !== 200 || result.error) throw new Error('Question directory unavailable');
  const page = v.parse(directory, result.data);
  if (cursor !== null && page.next === cursor) throw new Error('Repeated question cursor');
  const ids = new Set<string>();
  const sources = new Map<string, (typeof page.rows)[number]['community']>();
  const rows: WorkQuestionChoice[] = page.rows.map(({ question, community }) => {
    const known = sources.get(community.id);
    if (
      !v.is(uuid, question.id) ||
      ids.has(question.id) ||
      !activeWorkQuestion(question, community.id) ||
      (known &&
        (known.title !== community.title ||
          known.address !== community.address ||
          known.summary !== community.summary)) ||
      question.id.slice(24, 28) !== community.id.slice(24, 28)
    )
      throw new Error('Unexpected question source');
    ids.add(question.id);
    sources.set(community.id, community);
    return { question, community: communityChoice(community) };
  });
  return { rows, next: page.next };
}

/** One disclosure batch for the selected window. A follow or a positive population
 * can supply a key but cannot supply a readable title or introduction. */
export async function workCommunityLabels(
  client: KernelClient,
  authorization: string | null,
  signal: AbortSignal,
  ids: string[],
): Promise<{ rows: CommunityChoice[]; incomplete: boolean }> {
  signal.throwIfAborted();
  if (!ids.length) return { rows: [], incomplete: false };
  const requested = new Set(ids);
  if (ids.length > POPULATION_LIMIT || requested.size !== ids.length || ids.some((id) => !workRealmId(id)))
    throw new Error('Invalid community selection');
  const result = await client.realms.$labels.post({ ids }, options(authorization, signal));
  signal.throwIfAborted();
  if (result.status !== 200 || result.error) throw new Error('Community labels unavailable');
  const page = v.parse(labels, result.data);
  const byId = new Map<string, CommunityChoice>();
  for (const realm of page.realms) {
    if (!requested.has(realm.id) || byId.has(realm.id)) throw new Error('Unexpected community label');
    byId.set(realm.id, communityChoice(realm));
  }
  return { rows: ids.flatMap((id) => byId.get(id) ?? []), incomplete: byId.size !== ids.length };
}

export async function joinedWorkCommunities(
  client: KernelClient,
  authorization: string,
  signal: AbortSignal,
  cursor: string | null,
) {
  const result = await client.me.realms.get({ query: cursor ? { cursor } : {}, ...options(authorization, signal) });
  signal.throwIfAborted();
  if (result.status !== 200 || result.error || !result.data) throw new Error('Memberships unavailable');
  const page = formatMyRealmsCurrent(result.data);
  if (cursor !== null && page.next === cursor) throw new Error('Repeated membership cursor');
  if (new Set(page.realms.map(({ realmId }) => realmId)).size !== page.realms.length)
    throw new Error('Duplicate membership');
  return {
    rows: page.realms.map(({ realmId, name, current }) =>
      communityChoice({ id: realmId, title: name, address: null, summary: current.description }),
    ),
    next: page.next ?? null,
  };
}

export async function exactWorkCommunity(
  client: KernelClient,
  authorization: string | null,
  signal: AbortSignal,
  text: string,
) {
  const target =
    text.startsWith('r/') && isPopulationAddress(text.slice(2))
      ? { address: text.slice(2).toLowerCase() }
      : { realmId: v.parse(communityId, text) };
  const result = await readHomeRealm(client, target, authorization ?? undefined, signal, { introduction: true });
  signal.throwIfAborted();
  if (result.status === 'not_found' || result.status === 'denied') return null;
  if (result.status !== 'ready') throw new Error('Community lookup unavailable');
  const { realmId, title, address, introduction } = result.realm;
  return communityChoice({ id: realmId, title, address, ...(introduction ? { summary: introduction } : {}) });
}
