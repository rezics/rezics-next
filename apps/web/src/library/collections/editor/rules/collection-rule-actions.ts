import type { KernelClient } from '@rezics/client';
import { parseFilter, type FilterDocument } from '@rezics/filter';
import { parseGeoSearchCriteria, type GeoSearchCriteria } from '@rezics/geo-contract';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../../kernel/client';
import type { SessionEnv } from '../../../../session/client';
import {
  asSession,
  fromKernel,
  kernelHeaders,
  refused,
  writeSession,
  type CollectionWriteResult,
} from '../../collection-records';
import { loadCollectionRule, loadCollectionRuleChoices } from './collection-rule-read';
import { validateRuleLabelPage } from './collection-rule-label-input';
import type { SavedQuerySource } from './saved-query-editor/selection';

export type RuleWriteResult = CollectionWriteResult & { deferRead?: true };
export type RuleWrite = {
  id?: string;
  revision?: number;
  title?: string;
  description?: string;
  filter?: FilterDocument;
  geo?: GeoSearchCriteria;
  sort: 'id' | 'distance';
  source?: SavedQuerySource;
  idempotencyKey: string;
};
export function validateRuleWrite(input: unknown): RuleWrite {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid rule');
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) =>
        !['id', 'revision', 'title', 'description', 'filter', 'geo', 'sort', 'source', 'idempotencyKey'].includes(key),
    ) ||
    typeof value.idempotencyKey !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.idempotencyKey) ||
    (value.sort !== 'id' && value.sort !== 'distance')
  )
    throw new Error('Invalid rule');
  const filter = value.filter === undefined ? undefined : parseFilter(value.filter);
  const geo = value.geo === undefined ? undefined : parseGeoSearchCriteria(value.geo);
  const source = value.source === undefined ? undefined : parseSavedQuerySource(value.source);
  if (
    (!filter && !geo) ||
    (geo && source?.kind !== 'catalogue') ||
    (value.sort === 'distance' && geo?.window.kind !== 'radius')
  )
    throw new Error('Invalid rule criteria');
  const rule = {
    ...(filter ? { filter } : {}),
    ...(geo ? { geo } : {}),
    sort: value.sort,
    ...(source ? { source } : {}),
  } satisfies Pick<RuleWrite, 'filter' | 'geo' | 'sort' | 'source'>;
  if (value.id !== undefined) {
    if (
      value.title !== undefined ||
      value.description !== undefined ||
      typeof value.id !== 'string' ||
      !value.id ||
      value.id.length > 128 ||
      typeof value.revision !== 'number' ||
      !Number.isSafeInteger(value.revision) ||
      value.revision < 0
    )
      throw new Error('Invalid rule revision');
    return {
      id: value.id,
      revision: value.revision,
      ...rule,
      idempotencyKey: value.idempotencyKey,
    };
  }
  if (
    value.revision !== undefined ||
    typeof value.title !== 'string' ||
    !value.title ||
    value.title.length > 512 ||
    typeof value.description !== 'string' ||
    value.description.length > 20000
  )
    throw new Error('Invalid Collection metadata');
  return {
    title: value.title,
    description: value.description,
    ...rule,
    idempotencyKey: value.idempotencyKey,
  };
}

function parseSavedQuerySource(value: unknown): SavedQuerySource {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== 1 ||
    !('kind' in value) ||
    (value.kind !== 'owner' && value.kind !== 'catalogue')
  )
    throw new Error('Invalid rule source');
  return { kind: value.kind };
}

/** One unchanged intent per retry. Native create and PUT retain all scope, gate and execution decisions. */
export async function submitCollectionRule(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  value: RuleWrite,
): Promise<RuleWriteResult> {
  try {
    const input = validateRuleWrite(value);
    const session = await writeSession(request, sessionEnv);
    if (!asSession(session)) return session;
    const headers = kernelHeaders(session.authorization, input.idempotencyKey);
    const rule = {
      ...(input.filter ? { filter: input.filter } : {}),
      ...(input.geo ? { geo: input.geo } : {}),
      sort: input.sort,
      ...(input.source ? { source: input.source } : {}),
    };
    const result = input.id
      ? await client.collections({ collectionId: input.id }).rule.put(
          {
            revision: input.revision!,
            ...rule,
          },
          { headers },
        )
      : await client.collections.post(
          {
            membershipKind: 'dynamic',
            title: input.title!,
            description: input.description!,
            visibility: 'private',
            rule,
          },
          { headers },
        );
    const id = result.data?.collection.id ?? input.id ?? '';
    const reply = fromKernel(result, id);
    if (input.id && !reply.ok) {
      const problem: unknown = result.error?.value;
      const code = problem && typeof problem === 'object' && 'code' in problem ? problem.code : undefined;
      if (
        [425, 429].includes(Number(result.status)) ||
        new Headers(result.headers).has('retry-after') ||
        code === 'semantic_not_ready' ||
        code === 'index_not_ready'
      )
        return { ...reply, deferRead: true };
    }
    return reply;
  } catch (error) {
    return refused(error);
  }
}

export const readCollectionRule = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    if (input !== undefined && (typeof input !== 'string' || !input || input.length > 128))
      throw new Error('Invalid Collection');
    return input as string | undefined;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadCollectionRule(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
export const saveCollectionRule = createServerFn({ method: 'POST' })
  .validator(validateRuleWrite)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return submitCollectionRule(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
export const readCollectionRuleChoices = createServerFn({ method: 'GET' })
  .validator(validateRuleLabelPage)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadCollectionRuleChoices(kernelClient(), getRequest(), env as Partial<SessionEnv>, data);
  });
