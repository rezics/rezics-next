import {
  PERSONAL_AGENT_CLIENT_ID,
  personalAgentPageCommandAllowed,
  personalAgentPageQueryAllowed,
} from '@rezics/auth-contract';
import type { PageRole } from '@rezics/blog';
import { GrantDeniedError } from '../../../access/contract/index.ts';
import { authoritativeTimeValue, type AuthoritativeTime, type CommandTransaction } from '../../../command/command.ts';
import type { AccountActor, Actor, AccessCheck } from '../../../request/access.ts';
import { readNativePartitionCoverage } from '../../../partition/partition.ts';
import { routeOf } from '../../../route/route.ts';
import { lockKnowledgeRevisionAccounts } from '../../access-port.ts';
import { MediaUnavailableError } from '../../media-errors.ts';
import { ContentForbiddenError } from '../../command-errors.ts';
import { currentViewer, holdMembership } from '../authority.ts';
import { pageRoles, query, type PageWrite } from '../operation.ts';
import share from '../share.sql';
import parent from './media-parent.sql';
import claim from './media-claim.sql';
import live from './media-live.sql';
import slot from './media-slot.sql';

type Article = { page_id: string; author_id: string | null; owner_id: string; visibility: string };
function edits(article: Article, accountId: string, role?: PageRole) {
  return (
    role === 'owner' || role === 'admin' || role === 'editor' || (role === 'author' && article.author_id === accountId)
  );
}

/** Reservations, upload completion and retry reads all resolve the live article and writing role.
 * Page writes hold the same Page lock through article removal and membership changes.
 */
export async function blogImageWriter(
  tx: CommandTransaction,
  actor: AccountActor,
  article: string,
  time: AuthoritativeTime,
  lock: boolean,
) {
  if (
    !actor.scopes.includes('account:update') ||
    (actor.clientId === PERSONAL_AGENT_CLIENT_ID && !personalAgentPageCommandAllowed(actor.scopes, 'saveArticle'))
  )
    return false;
  const route = routeOf(article);
  if (route === null) return false;
  const input = { route, article };
  const read = async () => (await query<Article>(tx)(parent, input)).rows[0];
  const observed = await read();
  if (!observed) return false;
  const session = { tx, accountId: actor.accountId, now: new Date(authoritativeTimeValue(time)) };
  if (lock) {
    const owner = (await query<{ owner_id: string }>(tx)(share, { route, page: observed.page_id })).rows[0];
    if (
      !owner ||
      owner.owner_id !== observed.owner_id ||
      (await lockKnowledgeRevisionAccounts(tx, actor.accountId, owner.owner_id, route)) !== 'active'
    )
      return false;
  }
  const current = lock ? await read() : observed;
  if (
    !current ||
    current.page_id !== observed.page_id ||
    !(await currentViewer(tx, actor)) ||
    !(await readNativePartitionCoverage(tx))
  )
    return false;
  const membership = (await pageRoles(session, [current.page_id])).get(current.page_id);
  if (!membership || !edits(current, actor.accountId, membership.role)) return false;
  if (lock && membership.account_id !== actor.accountId) {
    try {
      await holdMembership(session, membership.account_id, membership.role === 'owner');
    } catch (error) {
      if (error instanceof ContentForbiddenError) return false;
      throw error;
    }
  }
  return true;
}

export async function claimBlogImages(ctx: PageWrite, article: string, ids: string[], save: boolean) {
  if (!ids.length) return;
  if (ids.length > 32 || ids.some((id) => routeOf(id) !== ctx.route)) throw new MediaUnavailableError();
  const { rows } = await query<{ admitted: number }>(ctx.tx)(claim, {
    route: ctx.route,
    article,
    ids,
    claim: save,
    actor: ctx.accountId,
    at: ctx.now.toISOString(),
  });
  if (rows[0]?.admitted !== ids.length) throw new MediaUnavailableError();
}

export async function blogImageWidth(tx: CommandTransaction, route: number, media: string) {
  return (await query<{ width: number }>(tx)(slot, { route, media })).rows[0]?.width;
}

/** Re-evaluate the article release at disclosure time, including unpublished previews. */
export async function blogImageReadable(
  tx: CommandTransaction,
  actor: Actor,
  check: AccessCheck | null,
  time: AuthoritativeTime,
  media: string,
  source: { container_id: string; uploader_id: string | null; claimed_at: string | null },
) {
  const article = source.container_id;
  const route = routeOf(media);
  if (route === null || routeOf(article) !== route) throw new GrantDeniedError();
  const current = (await query<Article>(tx)(parent, { route, article })).rows[0];
  if (!current) return false;
  const now = new Date(authoritativeTimeValue(time));
  const published =
    source.claimed_at !== null &&
    (
      await query<{ selected: boolean }>(tx)(live, {
        route,
        article,
        page: current.page_id,
        media,
        at: now.toISOString(),
      })
    ).rows[0]?.selected === true;
  if (published && (current.visibility === 'public' || current.visibility === 'unlisted')) return true;
  if (
    actor.kind !== 'account' ||
    !check ||
    (actor.clientId === PERSONAL_AGENT_CLIENT_ID && !personalAgentPageQueryAllowed(actor.scopes, 'draft')) ||
    !(await check(tx, time)) ||
    !(await currentViewer(tx, actor)) ||
    !(await readNativePartitionCoverage(tx))
  )
    return false;
  const accountId = actor.accountId;
  const role = (await pageRoles({ tx, accountId, now }, [current.page_id])).get(current.page_id)?.role;
  if (published && role) return true;
  return edits(current, accountId, role) && (source.claimed_at !== null || source.uploader_id === accountId);
}
