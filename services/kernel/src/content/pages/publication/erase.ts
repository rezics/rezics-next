import type { CommandTransaction } from '../../../command/command.ts';
import { newId, routeOf } from '../../../route/route.ts';
import type { MediaId } from '../../model.ts';
import image from './media-erase.sql';
import { query } from '../operation.ts';
import lockPage from '../lock.sql';
import clear from './clear.sql';
import targetArticle from './erase-article-target.sql';
import eraseArticle from './erase-article.sql';
import targetCredit from './erase-credit-target.sql';
import eraseCredit from './erase-credit.sql';
import eraseHistory from './erase-history.sql';
import stamp from './stamp.sql';

/** Page deletion follows comment removal. Keep the head until the history has drained. */
export async function erasePage(
  tx: CommandTransaction,
  pageId: string,
): Promise<boolean | { purgeMediaId: MediaId } | { pending: true }> {
  const route = routeOf(pageId);
  if (route === null) throw new Error('Invalid Page ID in article erasure');
  const page = { route, page_id: pageId };
  const { rows } = await query<{ article_id: string; head_revision_id: string }>(tx)(targetArticle, page);
  const article = rows[0];
  if (!article) return false;
  const key = { ...page, article_id: article.article_id };
  const db = query(tx);
  const media = (
    await query<{ media_id: MediaId; collection_pending: boolean }>(tx)(image, {
      route,
      article: article.article_id,
    })
  ).rows[0];
  if (media) return media.collection_pending ? { pending: true } : { purgeMediaId: media.media_id };
  await db(clear, key);
  const selected = { ...key, head: article.head_revision_id };
  if ((await db(eraseHistory, selected)).rowCount) return true;
  if ((await db(eraseArticle, selected)).rowCount !== 1) throw new Error('Missing article head during erasure');
  return true;
}

/** A contributor's erasure preserves the Page's work but removes their account
 * credits and authored bylines, advancing validators even for a historical edit.
 */
export async function eraseTeamAuthor(tx: CommandTransaction, accountId: string): Promise<boolean> {
  const account = { account: accountId };
  const { rows } = await query<{ route: number; page_id: string; article_id: string }>(tx)(targetCredit, account);
  const target = rows[0];
  if (!target) return false;
  const { route, page_id } = target;
  const db = query(tx);
  await db(lockPage, { route, page: page_id });
  const version_id = newId(route);
  const result = await db(eraseCredit, { ...target, ...account, version_id });
  if (result.rowCount) await db(stamp, { route, page_id, version_id });
  return true;
}
