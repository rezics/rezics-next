import type { CommandTransaction } from '../../../command/command.ts';
import { routeOf } from '../../../route/route.ts';
import { query } from '../operation.ts';
import comments from './erase-comments.sql';
import pageComments from './erase-page-comments.sql';

/** Library erases the actor's follow edges. Each Content turn removes at most fifty comments. */
export async function erase(tx: CommandTransaction, accountId: string): Promise<boolean> {
  return !!(await query(tx)(comments, { account: accountId })).rowCount;
}

/** Drain comments before the owner deletes its articles. Readers retain their own Library records. */
export async function erasePage(tx: CommandTransaction, pageId: string): Promise<boolean> {
  const route = routeOf(pageId);
  if (route === null) throw new Error('Invalid Page ID in account erasure');
  return !!(await query(tx)(pageComments, { route, page: pageId })).rowCount;
}
