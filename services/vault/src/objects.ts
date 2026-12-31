import { checksum, type Revision } from '@rezics/vault/protocol';
import type { Pool } from 'pg';
import { input } from './input.ts';
import { lockVault, requireThat, type Session } from './store.ts';

// A vault membership alone cannot reveal historical parts. Use the same live envelope
// as changes delivery, including overlapping grants and the standby emergency boundary.
export async function readChunk(s: Session, vault: string, revision: string, position: number) {
  await lockVault(s, vault, 'read');
  const row = await s.tx.first<{ data: Buffer }>(
    `SELECT c.data FROM vault_revisions r
     JOIN vault_objects o ON o.vault=r.vault AND o.item=r.item AND o.revision=r.file_version
     JOIN vault_chunks c ON c.object_id=o.id
     WHERE r.vault=$1 AND r.id=$2 AND r.ciphertext IS NOT NULL
       AND o.touched IS NULL AND c.position=$4 AND EXISTS (
       SELECT 1 FROM vault_boxes b
       JOIN vault_access g ON g.vault=b.vault AND g.id=b.access_id
       WHERE b.vault=r.vault AND b.seq=r.seq AND b.ordinal=r.ordinal AND g.recipient=$3 AND b.box IS NOT NULL
     )`,
    vault,
    revision,
    s.actor,
    position,
  );
  requireThat(row, 403);
  return { data: row.data.toString('base64') };
}

async function allowUpload(s: Session, vault: string, revision: string, item: string, mode: 'read' | 'write') {
  await lockVault(s, vault, mode);
  requireThat(item !== vault, 403);
  const policy = await s.tx.first<{ writable: boolean; erased: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM vault_access g WHERE g.vault=$1 AND g.recipient=$3
         AND g.writable AND (g.item IS NULL OR g.item=$4)
     ) AS writable, EXISTS (
       SELECT 1 FROM vault_erasures WHERE vault=$1 AND
         ((kind='revision' AND target=$2) OR (kind='item' AND target=$4))
     ) AS erased`,
    vault,
    revision,
    s.actor,
    item,
  );
  requireThat(policy?.writable, 403);
  requireThat(!policy.erased, 410);
}

export async function uploadStatus(s: Session, vault: string, revision: string, item: string, batch: string) {
  await allowUpload(s, vault, revision, item, 'read');
  // The original operation may no longer be visible after a lost receipt. Suppress the
  // redundant transfer without returning any checksums or acknowledging a different batch.
  const accepted = await s.tx.first(
    `SELECT 1 FROM vault_commits c JOIN vault_revisions r ON r.vault=c.vault AND r.seq=c.seq
     WHERE c.vault=$1 AND c.id=$2 AND c.actor=$3 AND r.id=$4 AND r.item=$5`,
    vault,
    batch,
    s.actor,
    revision,
    item,
  );
  if (accepted) return { accepted: true };
  const rows = await s.tx.rows<{ position: number; digest: string }>(
    `SELECT c.position::float8, c.digest FROM vault_objects o JOIN vault_chunks c ON c.object_id=o.id
     WHERE o.vault=$1 AND o.revision=$2 AND o.actor=$3 AND o.item=$4 AND o.touched IS NOT NULL
     ORDER BY c.position`,
    vault,
    revision,
    s.actor,
    item,
  );
  return { chunks: rows.map(({ position, digest }) => [position, digest]) };
}

export async function putChunk(s: Session, vault: string, revision: string, position: number, body: unknown) {
  const { item, parts, data, bytes } = input.chunk(position, body);
  const digest = await checksum(data);
  await allowUpload(s, vault, revision, item, 'write');
  const stage = await s.tx.first<{ id: string }>(
    `INSERT INTO vault_objects AS o (vault,revision,actor,item,parts)
     SELECT $1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::bigint
     WHERE NOT EXISTS (SELECT 1 FROM vault_revisions WHERE vault=$1 AND id=$2)
     ON CONFLICT (vault,revision,actor) DO UPDATE SET touched=clock_timestamp()
     WHERE o.touched IS NOT NULL AND o.item=$4 AND o.parts=$5 RETURNING id`,
    vault,
    revision,
    s.actor,
    item,
    parts,
  );
  requireThat(stage, 409);
  const inserted = await s.tx.first(
    `INSERT INTO vault_chunks (object_id,position,digest,data) VALUES ($1,$2,$3,$4)
     ON CONFLICT DO NOTHING RETURNING position`,
    stage.id,
    position,
    digest,
    bytes,
  );
  if (!inserted)
    requireThat(
      await s.tx.first(
        'SELECT 1 FROM vault_chunks WHERE object_id=$1 AND position=$2 AND digest=$3',
        stage.id,
        position,
        digest,
      ),
      409,
    );
  return { ok: true };
}

// Positions are unique and bounded by parts at upload time. The exact ordered digest
// comparison proves completeness without loading any object bodies in the commit transaction.
export async function publishObject(s: Session, vault: string, row: Revision) {
  if (row.fileVersion !== row.id) {
    // validateLineage has checked the actor's live envelope for each direct
    // parent under this same vault lock. A digest alone conveys no authority.
    requireThat(
      await s.tx.first(
        `SELECT 1 FROM vault_revisions
         WHERE vault=$1 AND item=$2 AND id=ANY($3::uuid[]) AND file_version=$4
           AND ciphertext IS NOT NULL AND chunks=$5::text[] LIMIT 1`,
        vault,
        row.item,
        row.parents,
        row.fileVersion,
        row.chunks,
      ),
      403,
    );
    return;
  }
  requireThat(
    await s.tx.first(
      `UPDATE vault_objects o SET touched=NULL
       WHERE o.vault=$1 AND o.revision=$2 AND o.actor=$3 AND o.item=$4 AND o.touched IS NOT NULL
         AND o.parts=cardinality($5::text[])
         AND (SELECT array_agg(c.digest ORDER BY c.position) FROM vault_chunks c WHERE c.object_id=o.id)=$5
       RETURNING id`,
      vault,
      row.id,
      s.actor,
      row.item,
      row.chunks,
    ),
    409,
  );
}

export async function discardRevokedUploads(s: Session, vault: string, actor: string) {
  await s.tx.rows(
    `DELETE FROM vault_objects o WHERE o.vault=$1 AND o.actor=$2 AND o.touched IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM vault_access g WHERE g.vault=o.vault AND g.recipient=o.actor
         AND g.writable AND (g.item IS NULL OR g.item=o.item))`,
    vault,
    actor,
  );
}

// One transaction removes at most 32 parts from one upload. The remaining rows are
// the restart position. Keep the low positions for a writer resuming in upload order.
export async function expireUploadPage(pool: Pool, cutoff?: string): Promise<string | undefined> {
  const db = await pool.connect();
  try {
    await db.query(`BEGIN ISOLATION LEVEL READ COMMITTED;
      SET LOCAL lock_timeout = '500ms';
      SET LOCAL statement_timeout = '5s'`);
    // Take the same vault lock as putChunk and commit before reading the current
    // staging state. A writer may have refreshed or published the candidate while we waited.
    const { rows } = await db.query<{ id: string; cutoff: string }>(
      `SELECT pending.id, pending.cutoff::text AS cutoff
       FROM (
         SELECT id, vault, COALESCE($1::timestamptz, now() - interval '7 days') AS cutoff
         FROM vault_objects WHERE touched < COALESCE($1::timestamptz, now() - interval '7 days')
         ORDER BY touched LIMIT 1
       ) pending JOIN vaults v ON v.id=pending.vault FOR UPDATE OF v`,
      [cutoff],
    );
    const candidate = rows[0];
    if (candidate) {
      await db.query(
        `DELETE FROM vault_chunks
         WHERE object_id=$1 AND EXISTS (SELECT 1 FROM vault_objects WHERE id=$1 AND touched<$2)
           AND position=ANY(ARRAY(
             SELECT position FROM vault_chunks WHERE object_id=$1 ORDER BY position DESC LIMIT 32
           ))`,
        [candidate.id, candidate.cutoff],
      );
      // Delete only an empty parent. The cascade must never do the paging work.
      await db.query(
        `DELETE FROM vault_objects WHERE id=$1 AND touched<$2
           AND NOT EXISTS (SELECT 1 FROM vault_chunks WHERE object_id=$1)`,
        [candidate.id, candidate.cutoff],
      );
    }
    await db.query('COMMIT');
    db.release();
    return candidate?.cutoff;
  } catch (error) {
    db.release(true);
    throw error;
  }
}
