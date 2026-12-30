import { WEBSITE_CLIENT_ID } from '@rezics/auth-contract';
import { shareAccount } from '../access/account-share.ts';
import { admitGroup } from '../access/gates/admission.ts';
import { principalCommandIdentity, runCommand } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { consumeTrash, type TrashAdapter, type TrashContext, type TrashItem } from '../command/trash.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { partitionReadClient } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck, accessCommandAuthorization } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { atlasAccess, gamebookAccess, gameSaveAccess, launcherAccess, syncAccess } from './access.ts';
import namespaceLock from './namespace-lock.sql';
import restoreArea from './restore-area.sql';
import restoreRecord from './restore-record.sql';
import summary from './trash-preview.sql';

function productFor(app: string) {
  switch (app) {
    case 'launcher':
      return launcherAccess;
    case 'gamebook':
      return gamebookAccess;
    case 'game_saves':
      return gameSaveAccess;
    case 'atlas':
      return atlasAccess;
    default:
      return app.startsWith('sync_') ? syncAccess : null;
  }
}

const denied = () => new ProblemError('forbidden');

async function target(item: TrashItem, ctx: TrashContext, mode: 'read' | 'write') {
  const { route, ownerId: id, parentId: app, deletionId: episode } = item;
  if (!app || routeOf(id) !== route || ctx.actor.accountId !== id || ctx.actor.requestedBy !== null) throw denied();
  const product = productFor(app);
  // A named Launcher device cannot request account:update. The direct Website
  // owner can return its sealed snapshot without reading any Launcher data.
  const websiteLauncher = product === launcherAccess && ctx.actor.clientId === WEBSITE_CLIENT_ID;
  if (
    !product ||
    (!websiteLauncher && ctx.actor.clientId !== product.clientId) ||
    !ctx.actor.scopes.includes(product[mode]) ||
    (websiteLauncher && mode === 'write' && !ctx.actor.scopes.includes('account:update'))
  )
    throw denied();
  const action = product[mode];
  const group = product === gamebookAccess ? 'reading_progress' : 'application_data';
  await admitGroup({ ...ctx, access: () => ctx.access, group, clientAction: action });
  return { owner: { route, id }, action, params: { route, owner: id, app, episode } };
}

export const applicationDataTrash: readonly TrashAdapter[] = [
  {
    kinds: ['gamebook_save', 'application_record', 'application_area'],
    async preparePreview(item, ctx) {
      const { owner, action } = await target(item, ctx, 'read');
      const check = await accessCheck(ctx.access, ctx.actor, action, owner, ctx);
      return async (tx) => {
        const client = await partitionReadClient(tx, partitionOf(owner.route));
        if (!(await check(client))) throw denied();
      };
    },
    async preview(tx, item, ctx) {
      const { route, ownerId: owner, parentId: app, deletionId: episode } = item;
      if (!app) return null;
      const row = await nativeSourceQuery(tx, summary, { route, owner, app, episode });
      if (!row) return null;
      if (app === 'launcher' && ctx.actor.clientId === WEBSITE_CLIENT_ID) return { title: 'Launcher' };
      return item.kind === 'application_area' ? { title: app } : { title: row.record_id, text: app };
    },
    async restoreNative(item, ctx) {
      const { owner, action, params } = await target(item, ctx, 'write');
      const { pool, actor, clock, deadline, idempotencyKey } = ctx;
      const authorization = await accessCommandAuthorization(ctx.access, actor, action, owner, ctx, denied);
      const kind = 'application_data.' + params.app;
      const digest = requestDigest(kind, actor, { operation: 'restore', episode: item.deletionId });
      return runCommand(
        pool,
        {
          ...principalCommandIdentity(actor),
          partition: partitionOf(owner.route),
          clock,
          deadline,
          authorization,
          receipt: { kind, key: idempotencyKey, digest },
        },
        async (tx) => {
          await shareAccount(tx, owner.id);
          const state = await nativeSourceQuery(tx, namespaceLock, {
            route: owner.route,
            account_id: owner.id,
            app: params.app,
          });
          if (!state || (item.kind !== 'application_record' && state.generation >= 2147483647))
            throw new ProblemError('conflict');
          const result =
            item.kind === 'application_record'
              ? await tx.query(restoreRecord.sql, nativeQueryValues(restoreRecord, params))
              : await tx.query(
                  restoreArea.sql,
                  nativeQueryValues(restoreArea, { ...params, generation: state.generation + 1 }),
                );
          if (!result.rowCount || !(await consumeTrash(tx, item))) throw new ProblemError('conflict');
          return { value: {}, events: [{ type: 'com.rezics.application-data.changed.v1', data: {} }] };
        },
      );
    },
  },
];
