import { createHash } from 'node:crypto';
import {
  DRIVE_ACTIONS,
  DRIVE_CATEGORIES,
  DRIVE_PAGE_SIZE,
  type DRIVE_READS,
  type DriveAction,
  type DriveLink,
  type DriveProject,
  type DriveRequest,
  type DriveResponse,
  type DriveVersion,
} from '@rezics/operations/drive';
import { authoritativeTimeValue, type CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccountActor } from '../../request/access.ts';
import { prepareSubjectStorageType } from '../../semantic/references.ts';
import { requireHostedMedia, withTime } from '../video/authority.ts';
import { query, read, videoCoverage } from '../video/database.ts';
import { continuation, destination } from '../video/locator.ts';
import { denied, invalid, missing, route, type VideoDependencies } from '../video/model.ts';
import { fetchChunk, recordDownload, type HeldChunk } from './objects.ts';
import { readChargeRule } from './charges.ts';
import { reviewCharges } from './repricing.ts';
import { readSubjectCapacity, readSubjectRules } from './subject.ts';
import changes from './changes.sql';
import clock from './clock.sql';
import credits from './credits.sql';
import lookup from './lookup.sql';
import page from './page.sql';
import part from './part.sql';
import traffic from './traffic.sql';
import usage from './usage.sql';
import publicCost from './public-cost.sql';
import quotaRule from './quota-rule.sql';

export type Read = (typeof DRIVE_READS)[number];
export type DriveInput<K extends keyof DriveRequest> = { [P in K]: { op: P; input: DriveRequest[P] } }[K];
type Access = 'guest' | 'owner' | 'download' | 'review';
type Viewer = AccountActor | null;
const platform = '00000000-0000-0000-0000-000000000000';

async function can(deps: VideoDependencies, actor: AccountActor, action: DriveAction, deadline: number) {
  try {
    await requireHostedMedia(deps, actor, `drive:${action}`, deadline);
    return true;
  } catch (error) {
    if (error instanceof ProblemError && (error.code === 'forbidden' || error.code === 'platform_closed')) return false;
    throw error;
  }
}

function snapshot<T>(
  deps: VideoDependencies,
  deadline: number,
  fn: (db: CommandTransaction, at: string, generation: string) => Promise<T>,
) {
  return withTime(deps, deadline, undefined, (time) =>
    read(deps.pool, deadline, async (db) => fn(db, authoritativeTimeValue(time), await videoCoverage(db))),
  );
}

async function find(db: CommandTransaction, actor: Viewer, access: Access, op: string, id: string, at: string) {
  route(id);
  const result = await query<{ item: unknown }>(db)(lookup, {
    owner: actor?.accountId ?? null,
    principal: actor?.requestedBy ?? actor?.accountId ?? null,
    access,
    op,
    id,
    at,
  });
  return result.rows[0]?.item ?? missing();
}
export function current(
  deps: VideoDependencies,
  actor: Viewer,
  deadline: number,
  access: Access,
  op: string,
  id: string,
) {
  return snapshot(deps, deadline, (db, at) => find(db, actor, access, op, id, at));
}
export async function chunkAt(db: CommandTransaction, id: string, index: number) {
  return (await query<HeldChunk & { category: 'drive' | DriveProject }>(db)(part, { id, index })).rows[0] ?? missing();
}

export async function copyPart(
  db: CommandTransaction,
  actor: AccountActor,
  at: string,
  source: string,
  index: number,
  bytes: number,
  digest: string,
) {
  const version = (await find(db, actor, 'owner', 'version', source, at)) as DriveVersion;
  if (version.bytes !== bytes || version.sha256 !== digest) invalid();
  return chunkAt(db, source, index);
}

// Only an opaque recipient or reviewed release handle can select another account's bytes.
// Provider I/O holds no database connection. Repeat both authorization and selection afterwards.
export async function readPart(deps: VideoDependencies, actor: Viewer, input: DriveRequest['read'], deadline: number) {
  const { shareId, versionId, index } = input;
  if (index >= 131072 || (!actor && !shareId)) invalid();
  async function select() {
    let access: Access = 'guest';
    if (actor) {
      if (!shareId) {
        await requireHostedMedia(deps, actor, 'drive:read', deadline);
        access = 'owner';
      } else if (await can(deps, actor, 'download', deadline)) access = 'download';
      else {
        await requireHostedMedia(deps, actor, 'drive:review', deadline);
        access = 'review';
      }
    }
    const get = (mode: Access) =>
      snapshot(deps, deadline, async (db, at) => {
        if (shareId) {
          const link = (await find(db, actor, mode, 'link', shareId, at)) as DriveLink;
          if (!link.version || link.version.id !== versionId || link.kind === 'transfer') missing();
        } else await find(db, actor, 'owner', 'version', versionId, at);
        return chunkAt(db, versionId, index);
      });
    try {
      return await get(access);
    } catch (e) {
      if (
        !actor ||
        access !== 'download' ||
        !(e instanceof ProblemError) ||
        e.code !== 'not_found' ||
        !(await can(deps, actor, 'review', deadline))
      )
        throw e;
      return get('review');
    }
  }
  const held = await select();
  const bytes = await fetchChunk(deps.fileStore, held);
  if ((await select()).id !== held.id) missing();
  await recordDownload(deps.pool, held.category, versionId, held.size, deadline);
  return { index, sha256: held.sha256, base64: Buffer.from(bytes).toString('base64') };
}

async function sequence(db: CommandTransaction, owner: string) {
  return (await query<{ seq: string }>(db)(clock, { owner })).rows[0]!.seq;
}

async function storage(
  deps: VideoDependencies,
  actor: AccountActor,
  scope: DriveRequest['usage']['scope'],
  deadline: number,
) {
  const { ownerId: owner, ownerKind: kind } = scope ?? { ownerId: actor.accountId, ownerKind: 'account' };
  const type = kind === 'subject' ? await prepareSubjectStorageType(deps, actor, owner, deadline) : null;
  return snapshot(deps, deadline, async (db) => {
    const subject = type ? await readSubjectCapacity(db, owner, (await type(db)) ?? missing()) : null;
    const rows = await query<{ item: DriveResponse['usage']['items'][number] }>(db)(usage, {
      owner,
      kind,
      categories: kind === 'subject' ? ['wiki', 'video'] : [...DRIVE_CATEGORIES],
    });
    const contribution =
      kind === 'account' && owner === actor.accountId
        ? (await query<{ category: string; files: number; bytes: string }>(db)(credits, { owner })).rows
        : [];
    const costs =
      kind === 'platform' ? (await query<{ distribution: string; archive: string }>(db)(publicCost, {})).rows[0] : null;
    return {
      ownerKind: kind,
      ownerId: owner,
      subject,
      platformPools: costs ? { distributionBytes: costs.distribution, archiveBytes: costs.archive } : null,
      items: rows.rows.map((row) => row.item),
      contributions: contribution.map((row) => ({ ...row, bytes: Number(row.bytes) })),
    };
  });
}

type PageOp = 'list' | 'links' | 'resources' | 'uploads' | 'versions';
async function list(deps: VideoDependencies, actor: AccountActor, { op, input }: DriveInput<PageOp>, deadline: number) {
  const holder =
    op === 'resources' && input.scope?.ownerKind === 'subject'
      ? await prepareSubjectStorageType(deps, actor, input.scope.ownerId, deadline)
      : null;
  const { cursor, ...filter } = input;
  const data = jsonObjectParameter({ ...filter, principal: actor.requestedBy ?? actor.accountId });
  const binding = 'drive/' + op + '/' + createHash('sha256').update(JSON.stringify(data)).digest('hex');
  const after = cursor ? destination<{ generation: string; boundary: object }>(deps, actor, binding, cursor) : null;
  return snapshot(deps, deadline, async (db, at, generation) => {
    if (holder && !(await holder(db))) missing();
    if (after && after.generation !== generation) throw new ProblemError('stale_cursor');
    const { rows } = await query<{ item: unknown; boundary: object }>(db)(page, {
      owner: actor.accountId,
      op,
      data,
      at,
      cursor: jsonObjectParameter(after?.boundary ?? {}),
    });
    const items = rows.slice(0, DRIVE_PAGE_SIZE).flatMap((row) => (row.item === null ? [] : [row.item]));
    const next =
      rows.length > DRIVE_PAGE_SIZE
        ? continuation(deps, actor, binding, { generation, boundary: rows[DRIVE_PAGE_SIZE - 1]!.boundary })
        : null;
    return { items, next };
  });
}

export async function readDrive(deps: VideoDependencies, actor: Viewer, command: DriveInput<Read>, deadline: number) {
  const { op, input } = command;
  if (op === 'read') return readPart(deps, actor, input, deadline);
  if (op === 'resolve') {
    if (actor) await requireHostedMedia(deps, actor, 'drive:download', deadline);
    return current(deps, actor, deadline, actor ? 'download' : 'guest', 'link', input.id);
  }
  if (!actor) denied();
  const owner = actor.accountId;
  if (op === 'capabilities') {
    const actions: DriveAction[] = [];
    for (const action of DRIVE_ACTIONS) if (await can(deps, actor, action, deadline)) actions.push(action);
    return {
      accountId: owner,
      actions,
      sequence: actions.includes('read') ? await snapshot(deps, deadline, (db) => sequence(db, owner)) : '0',
    };
  }
  const scope = op === 'usage' || op === 'resources' ? input.scope : undefined;
  if (scope) {
    if (scope.ownerKind === 'platform' ? scope.ownerId !== platform : scope.ownerId === platform) invalid();
    if (scope.ownerKind !== 'platform') route(scope.ownerId);
  }
  let action: DriveAction = 'read';
  if (
    op === 'traffic' ||
    op === 'quotaRule' ||
    op === 'subjectRules' ||
    op === 'chargeRule' ||
    op === 'chargeReview' ||
    (scope && (scope.ownerKind !== 'account' || scope.ownerId !== owner))
  )
    action = 'admin';
  if (op === 'uploads' || op === 'status') action = 'upload';
  if (op === 'links') {
    if (input.queue === 'review') action = 'review';
    if (input.queue === 'published') action = 'download';
    if (input.queue === 'received') action = (await can(deps, actor, 'download', deadline)) ? 'download' : 'transfer';
  }
  if ((op === 'usage' || op === 'resources' || op === 'subjectCapacity') && action === 'read') {
    if (!(await can(deps, actor, 'read', deadline))) {
      await requireHostedMedia(deps, actor, 'drive:admin', deadline);
      action = 'admin';
    }
  } else {
    await requireHostedMedia(deps, actor, `drive:${action}`, deadline);
  }
  if (op === 'list') {
    if (input.trash && (input.search || (input.sort && input.sort !== 'modified'))) invalid();
    if (input.search && input.sort && input.sort !== 'name') invalid();
  }
  switch (op) {
    case 'get':
    case 'status':
      return current(deps, actor, deadline, 'owner', op, input.id);
    case 'resources': {
      const page = await list(deps, actor, command, deadline);
      if (action !== 'admin') return page;
      return { ...page, items: page.items.map((value) => ({ ...(value as object), name: null })) };
    }
    case 'usage':
      return storage(deps, actor, scope, deadline);
    case 'subjectCapacity': {
      const type = await prepareSubjectStorageType(deps, actor, input.subjectId, deadline);
      return snapshot(deps, deadline, async (db) => ({
        subject: await readSubjectCapacity(db, input.subjectId, (await type(db)) ?? missing()),
      }));
    }
    case 'subjectRules':
      return snapshot(deps, deadline, (db) => readSubjectRules(db, input));
    case 'quotaRule':
      if (input.accountId) route(input.accountId);
      return snapshot(
        deps,
        deadline,
        async (db) =>
          (
            await query<{ item: DriveResponse['quotaRule'] }>(db)(quotaRule, {
              category: input.category,
              account: input.accountId,
            })
          ).rows[0]!.item,
      );
    case 'chargeRule':
      return snapshot(deps, deadline, (db) => readChargeRule(db, actor.accountId, input));
    case 'chargeReview':
      return reviewCharges(deps, actor, input, deadline);
    case 'traffic': {
      const date = Date.parse(input.day);
      if (
        !Number.isFinite(date) ||
        input.day !== new Date(date).toISOString().slice(0, 10) ||
        input.day.startsWith('0000')
      )
        invalid();
      return snapshot(deps, deadline, async (db) => ({
        items: (
          await query<{ category: string; operation: string; requests: string; bytes: string }>(db)(traffic, input)
        ).rows.map((row) => ({ ...row, requests: Number(row.requests), bytes: Number(row.bytes) })),
      }));
    }
    case 'changes':
      return snapshot(deps, deadline, async (db) => {
        const head = await sequence(db, owner);
        const lag = BigInt(head) - BigInt(input.since);
        if (lag < 0n || lag > 4096n) throw new ProblemError('stale_cursor');
        const rows = (
          await query<DriveResponse['changes']['items'][number]>(db)(changes, { owner, since: input.since })
        ).rows;
        const items = rows.slice(0, DRIVE_PAGE_SIZE);
        return { items, sequence: items.at(-1)?.sequence ?? head, more: rows.length > items.length };
      });
    case 'links': {
      if (input.queue !== 'received') return list(deps, actor, command, deadline);
      const transfers = action === 'transfer' || (await can(deps, actor, 'transfer', deadline));
      const page = await list(deps, actor, command, deadline);
      return {
        ...page,
        items: page.items.filter((link) =>
          (link as DriveLink).kind === 'transfer' ? transfers : action === 'download',
        ),
      };
    }
    default:
      return list(deps, actor, command, deadline);
  }
}
