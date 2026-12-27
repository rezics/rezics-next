import type { KernelClient } from '@rezics/client';
import type { LibraryProfile } from '@rezics/definitions';
import { parseFilter, type FilterDocument } from '@rezics/filter';
import { parseGeoSearchCriteria, type GeoSearchCriteria } from '@rezics/geo-contract';
import { conditionMetadata, type ConditionMetadata } from '../../../../search/condition-editor-model';
import type { Release } from '../../../../subject/definitions';
import type { SessionEnv } from '../../../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../../../session/request';
import { validateRuleLabelPage } from './collection-rule-label-input';
import type { SavedQuerySource } from './saved-query-editor/selection';

export type SavedRule = {
  filter?: FilterDocument;
  geo?: GeoSearchCriteria;
  sort: 'id' | 'distance';
  source?: SavedQuerySource;
  revision: number;
  collectionRevision: number;
  releaseDigest: string;
  sourceGeneration: string;
};
export type ChoiceState = 'ready' | 'preparing' | 'unavailable';
export type RuleMeaning = {
  state: ChoiceState;
  digest: string;
  metadata?: ConditionMetadata;
  profiles: LibraryProfile[];
};
export type RuleChoices = {
  release: { state: ChoiceState; digest?: string; metadata?: ConditionMetadata; profiles: LibraryProfile[] };
  labels: { state: ChoiceState; values: { id: string; name: string }[]; next: string | null };
};
export type RulePage =
  | { state: 'new'; viewerId: string; choices: RuleChoices; intent: string; address?: { collectionId: string | null } }
  | {
      state: 'ready';
      viewerId: string;
      address?: { collectionId: string | null };
      id: string;
      title: string;
      rule: SavedRule;
      accepted?: RuleMeaning;
      choices: RuleChoices;
      intent: string;
    }
  | { state: 'denied' | 'unavailable' };

export type RuleChoicePage = { viewerId: string; choices: RuleChoices; address?: { q: string; cursor: string | null } };

const preparing = (problem: unknown): ChoiceState => {
  const code = problem && typeof problem === 'object' && 'code' in problem ? problem.code : undefined;
  return code === 'semantic_not_ready' || code === 'index_not_ready' ? 'preparing' : 'unavailable';
};
export const unavailableRuleChoices = (): RuleChoices => ({
  release: { state: 'unavailable', profiles: [] },
  labels: { state: 'unavailable', values: [], next: null },
});

async function loadRuleMeaning(
  client: KernelClient,
  authorization: string,
  digest: string,
  choices: RuleChoices,
): Promise<RuleMeaning> {
  if (choices.release.state === 'ready' && choices.release.digest === digest)
    return {
      state: 'ready',
      digest,
      ...(choices.release.metadata ? { metadata: choices.release.metadata } : {}),
      profiles: choices.release.profiles,
    };
  try {
    const response = await client.definitions.releases({ digest }).get({ headers: { authorization } });
    if (response.error || !response.data) return { state: preparing(response.error?.value), digest, profiles: [] };
    const release = response.data.release as Release;
    return {
      state: 'ready',
      digest,
      metadata: conditionMetadata({ ...release, digest }),
      profiles: Object.values(release.libraryProfiles ?? {}),
    };
  } catch {
    return { state: 'unavailable', digest, profiles: [] };
  }
}

/** Current native choices, one release and one bounded label page. Never an execution/permission preflight. */
export async function loadRuleChoices(
  client: KernelClient,
  authorization: string,
  labels?: { q?: string; cursor?: string },
): Promise<RuleChoices> {
  const result = unavailableRuleChoices();
  await Promise.all([
    (async () => {
      try {
        const active = await client.definitions.active.get({ headers: { authorization } });
        if (active.error || !active.data) {
          result.release.state = preparing(active.error?.value);
          return;
        }
        const response = await client.definitions
          .releases({ digest: active.data.digest })
          .get({ headers: { authorization } });
        if (response.error || !response.data) {
          result.release.state = preparing(response.error?.value);
          return;
        }
        const release = response.data.release as Release;
        result.release = {
          state: 'ready',
          digest: active.data.digest,
          metadata: conditionMetadata({ ...release, digest: active.data.digest }),
          profiles: Object.values(release.libraryProfiles ?? {}),
        };
      } catch {
        /* Keep unavailable metadata distinct from a ready empty registry. */
      }
    })(),
    (async () => {
      try {
        const prefix = validateRuleLabelPage(labels ?? {});
        const response = await client.libraryLabels.get({
          query: { limit: 100, ...prefix },
          headers: { authorization },
        });
        if (response.error || !response.data) {
          result.labels.state = preparing(response.error?.value);
          return;
        }
        result.labels = {
          state: 'ready',
          values: response.data.labels.map(({ id, name }) => ({ id, name })),
          next: response.data.next,
        };
      } catch {
        /* No ready empty fallback. */
      }
    })(),
  ]);
  return result;
}

/** The private GET is the sole rule authority; the public Collection DTO never supplies criteria. */
export async function loadCollectionRule(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  id?: string,
): Promise<RulePage> {
  try {
    if (await prepareSession(request, sessionEnv)) return { state: 'denied' };
    const authorization = viewerCredential(request);
    const viewerId = sessionSubject(request);
    if (!authorization || !viewerId) return { state: 'denied' };
    if (id === undefined)
      return {
        state: 'new',
        viewerId,
        address: { collectionId: null },
        choices: await loadRuleChoices(client, authorization),
        intent: crypto.randomUUID(),
      };
    const response = await client.collections({ collectionId: id }).rule.get({ headers: { authorization } });
    if (response.error || !response.data) return { state: response.status < 500 ? 'denied' : 'unavailable' };
    const { filter, geo, ...rule } = response.data.rule;
    const collection = await client.collections({ collectionId: id }).get({ headers: { authorization } });
    if (collection.error || !collection.data) return { state: 'unavailable' };
    const choices = await loadRuleChoices(client, authorization);
    return {
      state: 'ready',
      viewerId,
      address: { collectionId: id },
      id,
      title: collection.data.collection.title ?? id,
      rule: {
        ...rule,
        ...(filter === undefined ? {} : { filter: parseFilter(filter) }),
        ...(geo === undefined ? {} : { geo: parseGeoSearchCriteria(geo) }),
      },
      accepted: await loadRuleMeaning(client, authorization, rule.releaseDigest, choices),
      choices,
      intent: crypto.randomUUID(),
    };
  } catch {
    return { state: 'unavailable' };
  }
}

/** Even empty/preparing choices carry the identity of their one actual prepared read. */
export async function loadCollectionRuleChoices(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  address: { q?: string; cursor?: string },
): Promise<RuleChoicePage | null> {
  const prefix = validateRuleLabelPage(address);
  if (await prepareSession(request, sessionEnv)) return null;
  const authorization = viewerCredential(request);
  const viewerId = sessionSubject(request);
  return authorization && viewerId
    ? {
        viewerId,
        address: { q: prefix.q, cursor: prefix.cursor ?? null },
        choices: await loadRuleChoices(client, authorization, prefix),
      }
    : null;
}
