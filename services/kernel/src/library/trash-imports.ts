import { GrantDeniedError } from '../access/contract/errors.ts';
import type { CommandTransaction } from '../command/command.ts';
import { consumeTrash, registerTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { memoizedValue } from '../memoized.ts';
import { pg } from '../database/pg-fragment.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { admitGroup } from './access-port.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { requireEntryReviewer } from './entry-review-admission.ts';
import { ANILIST_LIMITS } from './list-import-anilist-parser.ts';
import { MAL_LIMITS } from './list-import-mal-parser.ts';
import { VNDB_LIMITS } from './list-import-vndb-parser.ts';

// A private upload is withdrawn at its one source header. Existing rows and review
// coordinates remain there through both stages. Only these closed identifiers enter SQL.
const providerNames = ['anilist', 'mal', 'vndb', 'bangumi'] as const;
type Provider = (typeof providerNames)[number];

function providers() {
  return memoizedValue(providers, () => {
    const liveWindow = pg`expires_at>statement_timestamp()`;
    return {
      anilist: {
        title: 'AniList',
        table: pg`library.list_import_anilist`,
        key: pg`import_id`,
        limit: ANILIST_LIMITS.uploads,
        available: pg`ordinal=-1`,
        renew: pg``,
      },
      mal: {
        title: 'MyAnimeList',
        table: pg`library.list_import_mal`,
        key: pg`id`,
        limit: MAL_LIMITS.uploads,
        available: liveWindow,
        renew: pg`, expires_at=clock_timestamp()+interval '7 days', document=CASE WHEN expires_at<=clock_timestamp() THEN jsonb_set(document,'{canceled}','true') ELSE document END`,
      },
      vndb: {
        title: 'VNDB',
        table: pg`library.vndb_import`,
        key: pg`upload_id`,
        limit: VNDB_LIMITS.uploads,
        available: liveWindow,
        renew: pg`, expires_at=clock_timestamp()+interval '24 hours', state=CASE WHEN expires_at<=clock_timestamp() THEN 'cancelled' ELSE state END`,
      },
      bangumi: {
        title: 'Bangumi',
        table: pg`library.bangumi_upload`,
        key: pg`upload_id`,
        limit: null,
        available: liveWindow,
        renew: pg`, expires_at=clock_timestamp()+interval '7 days', cancelled=cancelled OR expires_at<=clock_timestamp()`,
      },
    } as const satisfies Record<Provider, unknown>;
  });
}

const locator = (name: Provider, item: TrashItem) =>
  pg`route=${item.route} AND account_id=${item.ownerId}::uuid AND ${providers()[name].key}=${item.id}::uuid
    ${name === 'anilist' ? pg`AND ordinal=-1` : pg``}`;

export async function withdrawImport(tx: CommandTransaction, name: Provider, ownerId: string, id: string) {
  const route = routeOf(ownerId)!;
  const item = await registerTrash(tx, { route, ownerId, kind: 'library_import_' + name, id });
  const { table } = providers()[name];
  const expiry = name === 'anilist' ? pg`` : pg`AND expires_at>clock_timestamp()`;
  const result = await tx.query(
    pg`UPDATE ${table} SET deletion_id=${item.deletionId}::uuid
      WHERE ${locator(name, item)} AND deletion_id IS NULL ${expiry}`.compile(),
  );
  if (result.rowCount !== 1) throw new ProblemError('not_found');
}

function provider(item: TrashItem, ctx: TrashContext) {
  const name = item.kind.slice('library_import_'.length) as Provider;
  if (
    !item.kind.startsWith('library_import_') ||
    !providerNames.includes(name) ||
    item.ownerId !== ctx.actor.accountId ||
    item.route !== routeOf(item.ownerId) ||
    ctx.actor.requestedBy !== null
  )
    throw new ProblemError('forbidden');
  return name;
}

async function authority(item: TrashItem, ctx: TrashContext) {
  const name = provider(item, ctx);
  try {
    if (name === 'mal' || name === 'anilist') requireEntryReviewer(ctx.actor);
    if (
      !ctx.actor.scopes.includes('library_entry:update') ||
      (name === 'bangumi' && !ctx.actor.scopes.includes('library_entry:list'))
    )
      throw new ProblemError('forbidden');
    await admitGroup({
      ...ctx,
      access: () => ctx.access,
      group: 'library_portability',
      clientAction: 'library_entry:update',
    });
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    throw error;
  }
  return name;
}

export const importTrash: TrashAdapter = {
  kinds: providerNames.map((name) => 'library_import_' + name),
  async preparePreview(item, ctx) {
    const name = await authority(item, ctx);
    const action =
      name === 'bangumi' ? 'library_entry:list' : name === 'vndb' ? 'library_entry:update' : 'library_entry:read';
    const check = await accessCheck(ctx.access, ctx.actor, action, { route: item.route, id: item.ownerId }, ctx);
    return async (db) => {
      if (!(await check(db))) throw new ProblemError('forbidden');
    };
  },
  async preview(tx, item, ctx) {
    const name = provider(item, ctx);
    const result = await tx.query(
      pg`SELECT 1 FROM ${providers()[name].table}
          WHERE ${locator(name, item)} AND deletion_id=${item.deletionId}::uuid`.compile(),
    );
    return result.rowCount ? { title: providers()[name].title, text: item.id } : null;
  },
  async restoreNative(item, ctx) {
    const name = await authority(item, ctx);
    const { table, limit, renew } = providers()[name];
    const { route, ownerId, id, deletionId } = item;
    try {
      return await createLibraryCommandRunner(ctx).ownAccount(
        ctx.actor,
        {
          kind: 'library.import.restore',
          action: 'library_entry:update',
          deadline: ctx.deadline,
          input: { name, id, deletionId },
          requestKey: ctx.idempotencyKey,
        },
        async (tx) => {
          if (limit !== null) {
            await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`library.${name}:${ownerId}`]);
            const full = await tx.query(
              pg`SELECT 1 FROM ${table} WHERE route=${route} AND account_id=${ownerId}::uuid
             AND deletion_id IS NULL AND ${providers()[name].available} LIMIT 1 OFFSET ${limit - 1}`.compile(),
            );
            if (full.rowCount) throw new ProblemError('conflict');
          }
          if (!(await consumeTrash(tx, item))) throw new ProblemError('not_found');
          // Expired reviews may be inspected after recovery, never dispatched again.
          const restored = await tx.query(
            pg`UPDATE ${table} SET deletion_id=NULL${renew}
              WHERE ${locator(name, item)} AND deletion_id=${deletionId}::uuid`.compile(),
          );
          if (restored.rowCount !== 1) throw new ProblemError('conflict');
          return {
            value: { id },
            events: [{ type: 'com.rezics.library.personal-import.changed.v1', subject: ownerId, data: {} }],
          };
        },
      );
    } catch (error) {
      if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
      throw error;
    }
  },
};
