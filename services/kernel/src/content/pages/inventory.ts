import type { ManagedPage, ManagedPageCard, PageGrant, PageQueryFor, PageResultFor, PageSettings } from '@rezics/blog';
import { routeOf } from '../../route/route.ts';
import {
  deny,
  invalidCursor,
  missing,
  nextCursor,
  pageRoles,
  pageSize,
  query,
  readCursor,
  type PageRead,
  type PageSession,
} from './operation.ts';
import inventory from './inventory.sql';
import grants from './grants.sql';

const first = '00000000-0000-0000-0000-000000000000';
const beforeAll = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
type Candidate = {
  source: string;
  account_id: string;
  page_id: string | null;
  settings: PageSettings;
  version_id: string;
  available: boolean;
};

export async function mine(ctx: PageSession, input: PageQueryFor<'mine'>): Promise<PageResultFor<'mine'>> {
  const actor = ctx.accountId ?? deny();
  const limit = pageSize(input.limit);
  const key = await readCursor(ctx, input, 'mine');
  const [anchor, before] = key ? key.split('|') : [first, beforeAll];
  if (
    !anchor ||
    !before ||
    (anchor !== first && routeOf(anchor) === null) ||
    (before !== first && before !== beforeAll && routeOf(before) === null)
  )
    invalidCursor();
  const { rows } = await query<Candidate>(ctx.tx)(inventory, {
    route: routeOf(actor) ?? deny(),
    actor,
    anchor,
    before,
    deleted: input.deleted === 'yes',
    size: limit + 1,
  });
  const candidates = rows.slice(0, limit);
  const roles = await pageRoles(
    ctx,
    candidates.flatMap((row) => (row.page_id && row.available ? [row.page_id] : [])),
  );
  const items: ManagedPageCard[] = [];
  for (const row of candidates) {
    if (!row.page_id || !row.available) continue;
    const source = roles.get(row.page_id);
    // A direct grant and one or more organization grants may name the same Page.
    if (!source || source.account_id !== row.account_id) continue;
    items.push({ ...row.settings, id: row.page_id, role: source.role, versionId: row.version_id });
  }
  const last = candidates.at(-1);
  const next =
    rows.length > limit && last
      ? await nextCursor(ctx, input, 'mine', last.source + '|' + (last.page_id ?? first))
      : null;
  return { op: 'mine', items, next };
}

export async function manage(ctx: PageRead): Promise<ManagedPage> {
  const role = ctx.role ?? missing();
  const team =
    role === 'admin' || role === 'owner'
      ? (await query<PageGrant>(ctx.tx)(grants, { route: ctx.route, page: ctx.pageId })).rows
      : [];
  return { ...ctx.page, ownerId: ctx.ownerId, role, grants: team };
}
