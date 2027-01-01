import {
  defaultBlogTheme,
  isBlogLanguage,
  isBlogUrl,
  parseBlogTheme,
  type BlogThemeSettings,
  type PageCommandFor,
  type PageGrant,
  type PageReceipt,
  type PageSettings,
} from '@rezics/blog';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { newId, routeOf } from '../../route/route.ts';
import { conflict, invalid, missing, query, type PageWrite } from './operation.ts';
import create from './create.sql';
import write from './write.sql';
import admitTeam from './admit-team.sql';
import removeTeam from './remove-team.sql';
import insertTeam from './insert-team.sql';
import trashTeam from './trash-team.sql';

function settings(value: PageSettings) {
  if (
    !isBlogLanguage(value.language) ||
    !value.name.trim() ||
    [value.name, value.description].some((text) => text.includes('\0') || !text.isWellFormed())
  )
    invalid();
  for (const url of [value.avatarUrl, value.coverUrl, value.website]) {
    if (url !== undefined && !isBlogUrl(url)) invalid();
  }
  return jsonObjectParameter({ ...value, name: value.name.trim() });
}

function theme(value: BlogThemeSettings) {
  try {
    return jsonObjectParameter(parseBlogTheme(value));
  } catch {
    invalid();
  }
}

export async function createPage(
  tx: CommandTransaction,
  route: number,
  owner: string,
  at: string,
  input: PageCommandFor<'createPage'>,
): Promise<PageReceipt> {
  const pageId = newId(route);
  const versionId = newId(route);
  await query(tx)(create, {
    route,
    owner,
    at,
    page: pageId,
    version: versionId,
    settings: settings(input.settings),
    theme: theme(input.theme ?? defaultBlogTheme),
  });
  return { pageId, versionId };
}

async function replaceTeam(ctx: PageWrite, grants: PageGrant[]) {
  const address = { route: ctx.route, page: ctx.pageId };
  const ids = grants.map((grant) => grant.accountId);
  if (ids.includes(ctx.ownerId) || new Set(ids).size !== ids.length || ids.length > 32) invalid();
  const routes = ids.map((id) => routeOf(id) ?? invalid());
  // Hold each active grantee through commit, so account erasure cannot miss a newly issued grant.
  if (ids.length && (await query(ctx.tx)(admitTeam, { ids, routes })).rowCount !== ids.length) missing();
  await query(ctx.tx)(removeTeam, address);
  if (ids.length) await query(ctx.tx)(insertTeam, { ...address, ids, roles: grants.map((grant) => grant.role) });
}

type Change = PageCommandFor<'updatePage' | 'setTheme' | 'setTeam' | 'trashPage' | 'restorePage'>;

export async function changeSettings(ctx: PageWrite, input: Change): Promise<PageReceipt> {
  const { tx, route, pageId, page } = ctx;
  if (page.versionId !== input.expectedVersionId) conflict();
  const versionId = newId(route);
  const address = { route, page: pageId };
  const deleted = input.op === 'trashPage';
  const result = await query(tx)(write, {
    ...address,
    at: ctx.now.toISOString(),
    version: versionId,
    expected: input.expectedVersionId,
    settings: input.op === 'updatePage' ? settings(input.settings) : null,
    theme: input.op === 'setTheme' ? theme(input.theme) : null,
    deleted,
    restore: input.op === 'restorePage',
  });
  if (result.rowCount !== 1) conflict();
  if (input.op === 'setTeam') await replaceTeam(ctx, input.grants);
  if (input.op === 'trashPage' || input.op === 'restorePage') await query(tx)(trashTeam, { ...address, deleted });
  return { pageId, versionId };
}
