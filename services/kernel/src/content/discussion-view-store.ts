import { Value } from 'typebox/value';
import type { AccessClient } from '../request/access.ts';
import { ProblemError } from '../http/problem-error.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { discussionViewSchemas, type DiscussionView } from './discussion-view-schemas.ts';
import inventory from './discussion-view-list.sql';
import erase from './discussion-view-erase.sql';

export function storedSelection(value: unknown) {
  if (!Value.Check(discussionViewSchemas().DiscussionViewSelectionSchema, value))
    throw new ProblemError('dependency_unavailable');
  return value;
}

/** Only account-authored inputs. Never join Realm presentation, current labels or posts here. */
export async function storedViews(client: AccessClient, owner: { route: number; id: string }) {
  const rows = await nativeSourceQuery(client, inventory, { route: owner.route, owner: owner.id });
  return rows.map((row): DiscussionView & { boardId: string } => ({
    viewId: row.view_id,
    name: row.name,
    realmId: row.realm_id,
    boardId: row.board_id,
    selection: storedSelection(row.selection),
    revision: row.revision,
    subscribed: row.subscribed,
  }));
}

// Terminal account cleanup must fill the caller's page when more keys exist.
// Retained rows are independent of the twenty active slots and have no alerts.
export async function deleteDiscussionViews(client: AccessClient, route: number, accountId: string, limit: number) {
  if (limit <= 0) return 0;
  return (
    await nativeSourceQuery(client, erase, { route, owner: accountId, limit })
  ).length;
}
