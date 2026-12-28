import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readNativePartitionCoverage } from '../partition/partition.ts';
import { routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import type { RatingCapabilityOptions } from './contract/capabilities.ts';
import { prepareRealmLabels, type Access, type Actor } from './dependencies.ts';
import { questionDirectoryAuthority, requireRealmQuestionView } from './question-directory.ts';
import { ratingQuestionView } from './question-view.ts';
import candidates from './work-question-window.sql';
import definitions from './work-question-definitions.sql';

type Dependencies = RatingCapabilityOptions & { pool: Pool; access: Access; tokens: KeyRing };
type Input = { prefix?: string; cursor?: string; limit?: number };
const firstId = '00000000-0000-0000-0000-000000000000';
const timed = { profile: 'search' } as const;

/** The last examined name can be protected. Keep both its contents and its
 * encoded length private, including for a guest who receives an empty page. */
function privateKey(name: string) {
  const bytes = Buffer.alloc(64 * 4);
  bytes.write(name);
  return bytes.toString('base64url');
}

export async function readWorkQuestionDirectory(deps: Dependencies, actor: Actor, input: Input, deadline: number) {
  const { clock } = ratingCapabilities(deps);
  const { prefix = '', limit = 20, cursor } = input;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    prefix.includes('\0') ||
    [...prefix].length > 64 ||
    [...prefix.normalize('NFKC')].length > 64
  )
    throw new ProblemError('invalid_request');
  const binding: ListCursorBinding = {
    route: 'GET /v1/rating-questions/work',
    viewer: actor.kind === 'account' ? actor.accountId : null,
    query: { prefix, limit, authority: questionDirectoryAuthority(actor) },
  };
  let afterId = firstId;
  let afterName: string | null = null;
  let placement: string | undefined;
  if (cursor !== undefined) {
    const decoded = await decodeListCursor(deps.tokens, binding, cursor, clock(), timed);
    if (!decoded.ok || decoded.epoch !== 1 || decoded.after.length !== 3) throw new ProblemError('invalid_cursor');
    const [key, id, generation] = decoded.after;
    if (typeof key !== 'string' || typeof id !== 'string' || routeOf(id) === null || typeof generation !== 'string')
      throw new ProblemError('invalid_cursor');
    afterName = Buffer.from(key, 'base64url').toString('utf8').replace(/\0+$/u, '');
    afterId = id;
    placement = generation;
  }

  const labels = await prepareRealmLabels(deps, actor, deadline);
  const page = await withBoundedReadOnlyTransaction(deps.pool, deadline, async (client) => {
    const generation = await readNativePartitionCoverage(client);
    if (!generation) throw new ProblemError('partition_unavailable');
    if (placement !== undefined && generation !== placement) throw new ProblemError('invalid_cursor');
    const window = await candidates.run(client, { prefix, after_name: afterName, after_id: afterId, limit });
    const consumed = window.slice(0, limit).map(({ id, realmId, sortKey }) => {
      const route = routeOf(id);
      if (!realmId || route === null || routeOf(realmId) !== route || realmId === GLOBAL_CONTEXT || sortKey === null)
        throw new ProblemError('dependency_unavailable');
      return { id, realmId, sortKey };
    });
    const communities = await labels(client, [...new Set(consumed.map(({ realmId }) => realmId))]);
    const visible = consumed.filter(({ realmId }) => communities.has(realmId));
    const found = visible.length
      ? await definitions.run(client, {
          ids: visible.map(({ id }) => id),
          realms: visible.map(({ realmId }) => realmId),
        })
      : [];
    if (found.length !== visible.length) throw new ProblemError('dependency_unavailable');
    const rows = found.map((row, index) => {
      const view = requireRealmQuestionView(ratingQuestionView(row));
      const source = visible[index]!;
      if (
        view.id !== source.id ||
        view.realmId !== source.realmId ||
        view.grain !== 'work' ||
        view.lifecycle.state !== 'active'
      )
        throw new ProblemError('dependency_unavailable');
      const question = {
        ...view,
        grain: view.grain,
        lifecycle: { ...view.lifecycle, state: view.lifecycle.state },
      } as const;
      return { question, community: communities.get(view.realmId)! };
    });
    return { rows, generation, last: window.length > limit ? consumed.at(-1) : undefined };
  });
  const next = page.last
    ? await encodeListCursor(
        deps.tokens,
        binding,
        { epoch: 1, after: [privateKey(page.last.sortKey), page.last.id, page.generation] },
        clock(),
        timed,
      )
    : null;
  return { rows: page.rows, next };
}
