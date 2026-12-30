import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool, PoolClient } from 'pg';
import type { AssetLicenseReader } from '../commerce/asset-shop-contract.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import withdraw from './trash-workspace-withdraw.sql';
import revokeSeats from './trash-workspace-seats.sql';
import { routeOf } from '../route/route.ts';
import { ProblemError } from '../http/problem-error.ts';
import {
  conflict,
  deny,
  enterWorkspace,
  invalid,
  manage,
  membership,
  missing,
  purchaseAccess,
  type Visit,
  type WorkspaceActor,
} from './workspace-access.ts';
import { privateCatalogue, validateItem } from './workspace-catalogue.ts';
import {
  workspaceChunkSize,
  workspaceFileSize,
  type WorkspaceItem,
  type WorkspaceCommand,
  type WorkspacePage,
  type WorkspaceFilter,
  type WorkspaceRead,
  type WorkspaceWrite,
  type WorkspaceReceipt,
} from './workspace-contract.ts';

type Row = {
  entry_id: string;
  revision: number;
  item: WorkspaceItem;
  seat_limit: number;
  catalogue: unknown;
  drafts: number;
  order_id: string | null;
  updated_at: Date;
};
type Seat = WorkspacePage['items'][number]['assigned'][number];
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const identity = (x: { ownerId: string; entryId: string }) => [x.ownerId, x.entryId];
async function load(tx: PoolClient, input: { ownerId: string; entryId: string; revision: number }) {
  const found =
    (
      await tx.query<Row>(
        'SELECT entry_id,revision,item,seat_limit,order_id,updated_at FROM library.test_workspace_record WHERE owner_id=$1 AND entry_id=$2 AND deletion_id IS NULL FOR SHARE',
        identity(input),
      )
    ).rows[0] ?? missing();
  if (found.revision !== input.revision) conflict();
  return found;
}
async function seats(tx: PoolClient, ownerId: string, entryId: string) {
  const { rows } = await tx.query<{ member_id: string; project: string; expires_at: Date | null }>(
    `
 SELECT s.member_id,s.project,s.expires_at FROM library.test_workspace_seat s
 JOIN access.organization_member m ON m.organization_id=s.owner_id AND m.member_account_id=s.member_id AND m.row_key=s.membership
 AND m.route=((get_byte(uuid_send(s.owner_id),10)*256)+get_byte(uuid_send(s.owner_id),11))
 WHERE s.owner_id=$1 AND s.entry_id=$2 AND m.valid @> clock_timestamp() AND (s.expires_at IS NULL OR s.expires_at>clock_timestamp())
 ORDER BY s.member_id`,
    [ownerId, entryId],
  );
  return rows.map((r) => ({
    memberId: r.member_id,
    project: r.project,
    expiresAt: r.expires_at?.toISOString() ?? null,
  }));
}
async function mySeat(tx: PoolClient, v: Visit, id: string): Promise<Seat | null> {
  if (!v.membership) return null;
  const s = (
    await tx.query<{ project: string; expires_at: Date | null }>(
      `
 SELECT project,expires_at FROM library.test_workspace_seat WHERE owner_id=$1 AND entry_id=$2 AND member_id=$3 AND membership=$4
 AND (expires_at IS NULL OR expires_at>clock_timestamp()) FOR SHARE`,
      [v.ownerId, id, v.actor.accountId, v.membership],
    )
  ).rows[0];
  return s ? { memberId: v.actor.accountId, project: s.project, expiresAt: s.expires_at?.toISOString() ?? null } : null;
}
async function progress(tx: PoolClient, owner: string, entry: string) {
  const result = await tx.query<{ sha256: string; received: string }>(
    `
 SELECT sha256,max(byte_offset+octet_length(body))::text AS received FROM library.test_workspace_chunk
 WHERE owner_id=$1 AND entry_id=$2 GROUP BY sha256`,
    [owner, entry],
  );
  return result.rows.map((r) => ({ sha256: r.sha256, received: Number(r.received) }));
}
function organizationFields(data: { tags: string[]; projects: string[]; notes: string }) {
  return { tags: data.tags, projects: data.projects, notes: data.notes };
}

export function createWorkspace(pool: Pool, node: string, shop?: AssetLicenseReader<PoolClient>) {
  async function visit<T>(
    actor: WorkspaceActor,
    ownerId: string,
    write: boolean,
    work: (tx: PoolClient, v: Visit) => Promise<T>,
  ): Promise<T> {
    if (!['development', 'test'].includes(process.env.NODE_ENV ?? '')) return deny();
    return withBoundedCommandConnection(pool, actor.deadline, async (tx) => {
      await tx.query('BEGIN');
      try {
        // The first write and all subsequent seat, upload and metadata operations share one owner lock.
        await tx.query(
          write
            ? 'SELECT pg_advisory_xact_lock(hashtextextended($1,0))'
            : 'SELECT pg_advisory_xact_lock_shared(hashtextextended($1,0))',
          ['library-workspace/' + ownerId],
        );
        const v = await enterWorkspace(tx, node, ownerId, actor);
        const result = await work(tx, v);
        await tx.query('COMMIT');
        return result;
      } catch (error) {
        await tx.query('ROLLBACK').catch(() => {});
        throw error;
      }
    });
  }
  async function page(actor: WorkspaceActor, f: WorkspaceFilter): Promise<WorkspacePage> {
    return visit(actor, f.ownerId, false, async (tx, v) => {
      const { ownerId, role, organization } = v;
      if (f.view === 'licenses') {
        if ((f.orderId && f.before) || f.after || f.entryId || f.query || f.project || f.tag || f.subjectId || f.sha256)
          return invalid();
        if (!shop?.licenseChoices || !shop.settledLicense || !(await purchaseAccess(tx, v))) return deny();
        const licenses = await shop.licenseChoices(tx, ownerId, {
          ...(f.before ? { before: f.before } : {}),
          ...(f.orderId ? { orderId: f.orderId } : {}),
        });
        return { ownerId, role, organization, licenses, curators: [], items: [], next: null };
      }
      if (f.orderId || f.before) return invalid();
      const restricted = role === 'member';
      const result = await tx.query<Row>(
        `
     SELECT r.entry_id,r.revision,r.item,r.order_id,r.seat_limit,r.updated_at,
       COALESCE(jsonb_array_length(r.catalogue->'records'),0) AS drafts,
       CASE WHEN $3::uuid IS NOT NULL THEN r.catalogue END AS catalogue
     FROM library.test_workspace_record r
     LEFT JOIN library.test_workspace_seat s ON (s.owner_id,s.entry_id,s.member_id)=(r.owner_id,r.entry_id,$4)
       AND s.membership=$5 AND (s.expires_at IS NULL OR s.expires_at>clock_timestamp())
     WHERE r.owner_id=$1 AND r.deletion_id IS NULL AND ($2::uuid IS NULL OR r.entry_id>$2) AND ($3::uuid IS NULL OR r.entry_id=$3)
       AND (NOT $6::boolean OR s.member_id IS NOT NULL)
       AND ($7::text IS NULL OR CASE WHEN $6 THEN s.project=$7 ELSE r.item->'projects' ? $7 END)
       AND ($8::text IS NULL OR r.item->'tags' ? $8)
       AND ($9::text IS NULL OR r.item->>'subjectId'=$9 OR r.item->>'targetId'=$9)
       AND ($10::text IS NULL OR r.item->'files' @> jsonb_build_array(jsonb_build_object('sha256',$10::text)))
       AND ($11::text IS NULL OR strpos(lower(concat_ws(' ',r.item->>'title',r.item->>'kind',r.item->>'version',r.item->>'tags')),lower($11))>0)
       ORDER BY r.entry_id LIMIT 13`,
        [
          ownerId,
          f.after ?? null,
          f.entryId ?? null,
          actor.accountId,
          v.membership,
          restricted,
          f.project ?? null,
          f.tag ?? null,
          f.subjectId ?? null,
          f.sha256 ?? null,
          f.query ?? null,
        ],
      );
      const items: WorkspacePage['items'] = [];
      for (const row of result.rows.slice(0, 12)) {
        const { item, entry_id: entryId, revision, seat_limit: seatLimit } = row;
        const mine = await mySeat(tx, v, entryId);
        if (restricted && !mine) continue;
        const confirmed =
          row.order_id && shop?.settledLicense && (await purchaseAccess(tx, v))
            ? await shop.settledLicense(tx, ownerId, row.order_id)
            : null;
        items.push({
          entryId,
          revision,
          seatLimit,
          draftCount: row.drafts,
          updatedAt: row.updated_at.toISOString(),
          item: restricted ? { ...item, notes: '', projects: [mine!.project] } : item,
          mine,
          assigned: role === 'owner' ? await seats(tx, ownerId, entryId) : [],
          status: item.source === 'purchase' ? (confirmed ? 'settled' : 'unavailable') : item.source,
          copies: item.source === 'internal' ? await progress(tx, ownerId, entryId) : [],
          ...(row.catalogue ? { catalogue: JSON.stringify(row.catalogue) } : {}),
        });
      }
      const curators =
        role === 'owner' && organization
          ? (
              await tx.query<{ member_id: string }>(
                `
      SELECT c.member_id FROM library.test_workspace_curator c JOIN access.organization_member m ON m.organization_id=c.owner_id
        AND m.member_account_id=c.member_id AND m.row_key=c.membership
      WHERE c.owner_id=$1 AND m.valid @> clock_timestamp() ORDER BY c.member_id`,
                [ownerId],
              )
            ).rows.map((row) => row.member_id)
          : [];
      return {
        ownerId,
        role,
        organization,
        curators,
        items,
        next: result.rows.length > 12 ? result.rows[11]!.entry_id : null,
      };
    });
  }
  async function change(tx: PoolClient, v: Visit, c: WorkspaceCommand): Promise<WorkspaceReceipt> {
    const { ownerId, actor } = v;
    const { op } = c;
    if (c.op === 'curator') {
      if (!v.organization) deny();
      if (c.allow) {
        const member = await membership(tx, ownerId, c.memberId, node);
        if (member.role === 'owner') invalid();
        // Ended memberships are no longer visible to the owner and must release editor capacity.
        await tx.query(
          `DELETE FROM library.test_workspace_curator c WHERE c.owner_id=$1 AND NOT EXISTS (
             SELECT 1 FROM access.organization_member m WHERE m.organization_id=c.owner_id
               AND m.member_account_id=c.member_id AND m.row_key=c.membership
               AND m.valid @> statement_timestamp()
           )`,
          [ownerId],
        );
        const count = await tx.query(
          'SELECT 1 FROM library.test_workspace_curator WHERE owner_id=$1 AND member_id<>$2 LIMIT 64',
          [ownerId, c.memberId],
        );
        if (count.rows.length >= 64) conflict();
        await tx.query(
          'INSERT INTO library.test_workspace_curator (owner_id,member_id,membership) VALUES($1,$2,$3) ON CONFLICT(owner_id,member_id) DO UPDATE SET membership=EXCLUDED.membership',
          [ownerId, c.memberId, member.key],
        );
      } else
        await tx.query('DELETE FROM library.test_workspace_curator WHERE owner_id=$1 AND member_id=$2', [
          ownerId,
          c.memberId,
        ]);
      return { op, entryId: null, revision: 0 };
    }
    const { entryId } = c;
    const key = identity(c);
    if (c.op === 'add' || c.op === 'link') {
      let item: WorkspaceItem,
        seatLimit: number,
        orderId: string | null = null,
        catalogue: string | null = null;
      if (c.op === 'add') {
        item = c.item;
        seatLimit = c.seatLimit;
        if (
          item.source === 'purchase' ||
          (item.source === 'internal' && item.files.some((f) => f.size > workspaceFileSize))
        )
          invalid();
        catalogue = privateCatalogue(c.catalogue);
      } else {
        if (!shop?.settledLicense || !(await purchaseAccess(tx, v))) return deny();
        const offer = (await shop.settledLicense(tx, ownerId, c.orderId)) ?? missing();
        orderId = c.orderId;
        seatLimit = offer.license.seats;
        item = {
          title: offer.title,
          kind: offer.kind,
          version: offer.version,
          subjectId: offer.productId,
          targetId: offer.targetId,
          terms: offer.license.terms,
          files: offer.files,
          source: 'purchase',
          ...organizationFields(c),
        };
      }
      validateItem(item);
      if (
        (
          await tx.query(
            "SELECT 1 FROM library.test_workspace_action WHERE owner_id=$1 AND receipt->>'entryId'=$2 AND receipt->>'op' IN ('link','add') LIMIT 1",
            key,
          )
        ).rowCount
      )
        conflict();
      const room = (
        await tx.query<{ n: number; total: string }>(
          `SELECT count(*)::int AS n,
    COALESCE(sum(CASE WHEN item->>'source'='internal' THEN
      (SELECT SUM((f->>'size')::bigint) FROM jsonb_array_elements(item->'files') f)
    ELSE 0 END),0)::text AS total FROM library.test_workspace_record WHERE owner_id=$1`,
          [ownerId],
        )
      ).rows[0]!;
      if (
        room.n >= 4096 ||
        Number(room.total) + (item.source === 'internal' ? item.files.reduce((n, p) => n + p.size, 0) : 0) >
          4 * 1024 ** 3
      )
        conflict();
      const result = await tx.query(
        `
    INSERT INTO library.test_workspace_record(owner_id,entry_id,item,catalogue,order_id,seat_limit,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
        [...key, JSON.stringify(item), catalogue, orderId, seatLimit, actor.accountId],
      );
      if (!result.rowCount) conflict();
      return { op, entryId, revision: 1 };
    }
    const row = await load(tx, c);
    if (c.op === 'remove') {
      const input = { owner: ownerId, id: entryId };
      if (!(await withdraw.run(tx, { ...input, route: routeOf(actor.accountId)!, actor: actor.accountId }))) conflict();
      // Restoring a record must not re-grant its old seats.
      await revokeSeats.run(tx, input);
      return { op, entryId, revision: 0 };
    }
    const item = row.item;
    if (c.op === 'edit') {
      const next = organizationFields(c);
      if (
        item.projects.some((project) => !next.projects.includes(project)) &&
        (await seats(tx, ownerId, entryId)).some((s) => !next.projects.includes(s.project))
      )
        conflict();
      Object.assign(item, next);
      validateItem(item);
    } else if (c.op === 'reset') {
      const file = item.files.find((f) => f.sha256 === c.sha256);
      if (item.source !== 'internal' || !file) return invalid();
      // A reset can discard an incomplete upload only. A verified file belongs to the record.
      const received = (await progress(tx, ownerId, entryId)).find((p) => p.sha256 === c.sha256)?.received;
      if (received !== undefined && received >= file.size) conflict();
      await tx.query('DELETE FROM library.test_workspace_chunk WHERE owner_id=$1 AND entry_id=$2 AND sha256=$3', [
        ...key,
        c.sha256,
      ]);
    } else {
      if (!v.organization) deny();
      if (c.op === 'revoke') {
        await tx.query('DELETE FROM library.test_workspace_seat WHERE owner_id=$1 AND entry_id=$2 AND member_id=$3', [
          ...key,
          c.memberId,
        ]);
      } else {
        if (!item.projects.includes(c.project)) invalid();
        if (
          c.expiresAt &&
          (!Number.isFinite(Date.parse(c.expiresAt)) ||
            new Date(c.expiresAt).toISOString() !== c.expiresAt ||
            Date.parse(c.expiresAt) <= Date.now())
        )
          invalid();
        const member = await membership(tx, ownerId, c.memberId, node);
        if (row.order_id) {
          if (!shop?.settledLicense || !(await purchaseAccess(tx, v))) return deny();
          const offer = await shop.settledLicense(tx, ownerId, row.order_id);
          if (!offer || !offer.license.commercial || offer.license.seats !== row.seat_limit || offer.license.seats < 2)
            return deny();
        }
        const active = await seats(tx, ownerId, entryId);
        if (active.filter((s) => s.memberId !== c.memberId).length >= Math.min(256, row.seat_limit)) conflict();
        await tx.query(
          `
     INSERT INTO library.test_workspace_seat(owner_id,entry_id,member_id,membership,project,expires_at)
     VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_id,entry_id,member_id)
     DO UPDATE SET membership=EXCLUDED.membership,project=EXCLUDED.project,expires_at=EXCLUDED.expires_at`,
          [...key, c.memberId, member.key, c.project, c.expiresAt],
        );
      }
    }
    await tx.query(
      `UPDATE library.test_workspace_record SET revision=revision+1,item=$3,updated_at=clock_timestamp()
    WHERE owner_id=$1 AND entry_id=$2`,
      [...key, JSON.stringify(item)],
    );
    return { op, entryId, revision: c.revision + 1 };
  }
  async function commit(actor: WorkspaceActor, key: string, c: WorkspaceCommand): Promise<WorkspaceReceipt> {
    return visit(actor, c.ownerId, true, async (tx, v) => {
      if (c.op === 'edit') {
        if (v.role === 'member') deny();
      } else manage(v);
      const id = [c.ownerId, actor.accountId, digest(key)];
      const intent = digest(canonicalize(c)!);
      const old = (
        await tx.query<{ intent: string; receipt: WorkspaceReceipt }>(
          'SELECT intent,receipt FROM library.test_workspace_action WHERE owner_id=$1 AND actor_id=$2 AND command_key=$3',
          id,
        )
      ).rows[0];
      if (old) {
        if (old.intent !== intent) throw new ProblemError('idempotency_conflict');
        return old.receipt;
      }
      const receipt = await change(tx, v, c);
      await tx.query(
        'INSERT INTO library.test_workspace_action(owner_id,actor_id,command_key,intent,receipt) VALUES($1,$2,$3,$4,$5)',
        [...id, intent, JSON.stringify(receipt)],
      );
      return receipt;
    });
  }

  async function upload(actor: WorkspaceActor, input: WorkspaceWrite) {
    return visit(actor, input.ownerId, true, async (tx, v) => {
      manage(v);
      const { item } = await load(tx, input);
      const { entryId, ownerId, offset, sha256 } = input;
      const pin = item.files.find((file) => file.sha256 === sha256);
      if (!pin || item.source !== 'internal' || offset % workspaceChunkSize || offset >= pin.size) return invalid();
      const bytes = Buffer.from(input.data, 'base64');
      if (bytes.length !== Math.min(workspaceChunkSize, pin.size - offset) || bytes.toString('base64') !== input.data)
        invalid();
      const key = [ownerId, entryId, sha256];
      const received = (await progress(tx, ownerId, entryId)).find((p) => p.sha256 === sha256)?.received ?? 0;
      if (offset < received) {
        if (
          !(
            await tx.query(
              'SELECT 1 FROM library.test_workspace_chunk WHERE owner_id=$1 AND entry_id=$2 AND sha256=$3 AND byte_offset=$4 AND body=$5',
              [...key, offset, bytes],
            )
          ).rowCount
        )
          conflict();
        return { received };
      }
      if (offset !== received) conflict();
      if (offset + bytes.length === pin.size) {
        const hash = createHash('sha256');
        for (let cursor = 0; cursor < offset;) {
          const batch = await tx.query<{ body: Buffer; pos: string }>(
            'SELECT byte_offset AS pos,body FROM library.test_workspace_chunk WHERE owner_id=$1 AND entry_id=$2 AND sha256=$3 AND byte_offset>=$4 ORDER BY byte_offset LIMIT 16',
            [...key, cursor],
          );
          if (!batch.rowCount) conflict();
          for (const row of batch.rows) {
            if (Number(row.pos) !== cursor) conflict();
            hash.update(row.body);
            cursor += row.body.length;
          }
        }
        if (hash.update(bytes).digest('hex') !== sha256) conflict();
      }
      await tx.query(
        'INSERT INTO library.test_workspace_chunk(owner_id,entry_id,sha256,byte_offset,body) VALUES($1,$2,$3,$4,$5)',
        [...key, offset, bytes],
      );
      return { received: offset + bytes.length };
    });
  }
  async function file(actor: WorkspaceActor, input: WorkspaceRead) {
    return visit(actor, input.ownerId, false, async (tx, v) => {
      const { ownerId, entryId, offset, sha256 } = input;
      const seat = v.organization ? await mySeat(tx, v, entryId) : null;
      if (v.organization && (!seat || seat.project !== input.project)) return missing();
      const { item } = await load(tx, input);
      if (seat && !item.projects.includes(seat.project)) return missing();
      const pin = item.files.find((f) => f.sha256 === sha256);
      if (item.source !== 'internal' || !pin || offset >= pin.size || offset % workspaceChunkSize) return missing();
      const ready = (await progress(tx, ownerId, entryId)).some((p) => p.sha256 === sha256 && p.received === pin.size);
      if (!ready) return missing();
      const part =
        (
          await tx.query<{ body: Buffer }>(
            'SELECT body FROM library.test_workspace_chunk WHERE owner_id=$1 AND entry_id=$2 AND sha256=$3 AND byte_offset=$4',
            [ownerId, entryId, sha256, offset],
          )
        ).rows[0] ?? missing();
      return { size: pin.size, sha256, offset, data: part.body.toString('base64') };
    });
  }
  return { page, commit, file, upload };
}
export type WorkspacePort = ReturnType<typeof createWorkspace>;
