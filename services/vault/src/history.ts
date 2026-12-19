import { createHash } from 'node:crypto';
import {
  grantMessage,
  type Batch,
  type Commit,
  type Directory,
  type Grant,
  type Page,
  type Revision,
} from '@rezics/vault/protocol';
import { audit, directories, lockVault, person, requireThat, verifySignature, type Session } from './store.ts';

type Change = Omit<Commit, 'revisions'> & {
  revision: string;
  item: string;
  parents: string[];
  restoredFrom: string | null;
  ciphertext: string | null;
  box: string | null;
};

export async function changes(s: Session, id: string, after: number, epoch: number): Promise<Page> {
  const v = await lockVault(s, id, 'read');
  requireThat(epoch === v.epoch && after <= v.head, 409);
  // Cut by sequence before filtering. A completely invisible page must still advance.
  const next = Math.min(after + 64, v.head);
  const rows = await s.tx.rows<Change>(
    `SELECT c.seq::float8, c.id, c.actor, c.device, c.created, c.recorded, r.id AS revision,
            r.item, r.parents, r.restored_from AS "restoredFrom", r.ciphertext, mine.box
     FROM vault_commits c JOIN vault_revisions r USING(vault,seq)
     CROSS JOIN LATERAL (
       SELECT b.box FROM vault_boxes b JOIN vault_grants g ON g.vault=b.vault AND g.id=b.access_id
       WHERE b.vault=r.vault AND b.revision=r.id AND g.recipient=$2 ORDER BY g.id DESC LIMIT 1
     ) mine
     WHERE c.vault=$1 AND c.seq>$3 AND c.seq<=$4 ORDER BY c.seq,r.ordinal`,
    id,
    s.actor,
    after,
    next,
  );
  const commits: Commit[] = [];
  for (const row of rows) {
    let current = commits.at(-1);
    if (current?.seq !== row.seq) {
      const { id, seq, recorded, created, actor, device } = row;
      current = { id, seq, recorded, created, actor, device, revisions: [] };
      commits.push(current);
    }
    current.revisions.push({
      id: row.revision,
      item: row.item,
      parents: row.parents,
      ...(row.restoredFrom ? { restoredFrom: row.restoredFrom } : {}),
      ciphertext: row.ciphertext ?? '',
      keys: row.box ? [{ recipient: s.actor, box: row.box }] : [],
    });
  }
  return { commits, next, head: v.head, epoch };
}

function exactSet(expected: Set<string>, supplied: string[]) {
  return expected.size === supplied.length && supplied.every((id) => expected.delete(id));
}

// Offline edits can name a non-head parent, but cannot displace an unseen or unrelated version.
async function validateLineage(s: Session, id: string, revisions: Revision[]) {
  const requested = revisions.flatMap((r) => (r.restoredFrom ? [...r.parents, r.restoredFrom] : r.parents));
  if (requested.length) {
    const visible = await s.tx.rows<{ id: string; item: string }>(
      `SELECT r.id, r.item FROM vault_revisions r WHERE r.vault=$1 AND r.id=ANY($2::uuid[])
         AND EXISTS (SELECT 1 FROM vault_boxes b JOIN vault_grants g ON g.vault=b.vault AND g.id=b.access_id
           WHERE b.vault=r.vault AND b.revision=r.id AND g.recipient=$3 AND b.box IS NOT NULL)`,
      id,
      requested,
      s.actor,
    );
    const items = new Map(visible.map((r) => [r.id, r.item]));
    // Access and epoch are current. Retrying cannot make a hidden parent or restore source
    // readable. Treat absent and unrelated references identically to avoid revealing history.
    for (const r of revisions) {
      requireThat(new Set(r.parents).size === r.parents.length);
      for (const parent of r.parents) requireThat(items.get(parent) === r.item, 403);
      if (r.restoredFrom) requireThat(items.get(r.restoredFrom) === r.item, 403);
    }
  }
  const roots = revisions.filter((r) => !r.parents.length).map((r) => r.item);
  if (roots.length) {
    requireThat(
      !(await s.tx.first(
        'SELECT 1 FROM vault_revisions WHERE vault=$1 AND is_head AND item=ANY($2::uuid[]) LIMIT 1',
        id,
        roots,
      )),
      409,
    );
  }
}

async function lockedDirectory(s: Session, id: string) {
  await lockVault(s, id);
  const [directory] = await directories(s, id);
  requireThat(directory, 403);
  return directory;
}

export async function commit(s: Session, id: string, epoch: number, batch: Batch) {
  return append(s, await lockedDirectory(s, id), epoch, batch);
}

export async function push(s: Session, id: string, epoch: number, batches: Batch[]) {
  const directory = await lockedDirectory(s, id);
  const receipts = [];
  // Later edits can name earlier revisions in this transaction. A failure rolls back the whole group.
  for (const batch of batches) {
    const { seq } = await append(s, directory, epoch, batch);
    receipts.push({ id: batch.id, seq });
  }
  return { receipts };
}

async function append(s: Session, directory: Directory, epoch: number, batch: Batch) {
  const { id } = directory;
  const { revisions } = batch;
  requireThat(new Set(revisions.map((r) => r.id)).size === revisions.length);
  const refs = revisions.flatMap((r) => [r.id, ...r.parents, ...(r.restoredFrom ? [r.restoredFrom] : [])]);
  requireThat(
    !(await s.tx.first(
      `SELECT 1 FROM vault_erasures WHERE vault=$1 AND
      ((kind='revision' AND target=ANY($2::uuid[])) OR (kind='item' AND target=ANY($3::uuid[]))) LIMIT 1`,
      id,
      refs,
      revisions.map((r) => r.item),
    )),
    410,
  );

  // Rewrapping for a new access epoch can change envelopes after an acknowledgement was lost.
  const digest = createHash('sha256')
    .update(
      JSON.stringify([batch.created, revisions.map((r) => [r.id, r.item, r.parents, r.restoredFrom, r.ciphertext])]),
    )
    .digest();
  const existing = await s.tx.first<{ actor: string; digest: Buffer; seq: number }>(
    'SELECT actor,digest,seq::float8 FROM vault_commits WHERE vault=$1 AND id=$2',
    id,
    batch.id,
  );
  if (existing) {
    requireThat(existing.actor === s.actor && existing.digest.equals(digest), 409);
    return { seq: existing.seq };
  }

  requireThat(directory.epoch === epoch, 409);
  for (const revision of revisions) {
    requireThat(revision.item !== id || s.actor === directory.owner, 403);
    const applicable = directory.members.filter((m) => !m.item || m.item === revision.item);
    requireThat(
      applicable.some((m) => m.id === s.actor && m.write),
      403,
    );
    requireThat(
      exactSet(
        new Set(applicable.map((m) => m.id)),
        revision.keys.map((k) => k.recipient),
      ),
      409,
    );
  }
  await validateLineage(s, id, revisions);
  const inserted = await s.tx.first<{ seq: number }>(
    `WITH tick AS (
       UPDATE vaults SET head=head+1,
         recorded=GREATEST(clock_timestamp()::timestamptz(3), recorded + interval '1 millisecond')
       WHERE id=$1 RETURNING head,recorded
     )
     INSERT INTO vault_commits (vault,seq,id,actor,device,recorded,created,digest)
     SELECT $1,head,$2,$3,$4,recorded,$5,$6 FROM tick RETURNING seq::float8`,
    id,
    batch.id,
    s.actor,
    s.device,
    batch.created,
    digest,
  );
  requireThat(inserted, 409);
  const { seq } = inserted;
  const parents = revisions.flatMap((r) => r.parents);
  if (parents.length)
    await s.tx.rows(
      'UPDATE vault_revisions SET is_head=false WHERE vault=$1 AND id=ANY($2::uuid[]) AND is_head',
      id,
      parents,
    );
  await s.tx.rows(
    `INSERT INTO vault_revisions (vault,id,seq,ordinal,item,parents,restored_from,ciphertext)
     SELECT $1,(r->>'id')::uuid,$2,ord,(r->>'item')::uuid,
       ARRAY(SELECT jsonb_array_elements_text(r->'parents')::uuid),
       (r->>'restoredFrom')::uuid,r->>'ciphertext'
     FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS incoming(r,ord)`,
    id,
    seq,
    JSON.stringify(revisions),
  );
  const keys = revisions.flatMap((r) => r.keys.map((k) => ({ revision: r.id, item: r.item, ...k })));
  await s.tx.rows(
    `INSERT INTO vault_boxes (vault,revision,access_id,box)
     SELECT $1,k.revision,g.id,k.box
     FROM jsonb_to_recordset($2::jsonb) k(revision uuid,item uuid,recipient uuid,box text)
     JOIN vault_grants g ON g.vault=$1 AND g.recipient=k.recipient AND (g.item IS NULL OR g.item=k.item)`,
    id,
    JSON.stringify(keys),
  );
  await audit(s, id, 'commit', batch.id);
  return { seq };
}

export async function membership(
  s: Session,
  id: string,
  epoch: number,
  recipient: string,
  item: string | null,
  grant?: Grant,
) {
  const v = await lockVault(s, id);
  requireThat(v.owner === s.actor && recipient !== v.owner, 403);
  requireThat(item !== id, 403);
  requireThat(epoch === v.epoch, 409);
  const removed = await s.tx.first(
    'DELETE FROM vault_grants WHERE vault=$1 AND recipient=$2 AND item IS NOT DISTINCT FROM $3::uuid RETURNING id',
    id,
    recipient,
    item,
  );
  if (grant) {
    requireThat(grant.head === v.head, 409);
    const { member, boxes } = grant;
    const registered = await person(s.tx, recipient);
    requireThat(registered.publicKey === member.publicKey && registered.signingKey === member.signingKey, 409);
    requireThat(member.proof, 403);
    const owner = await person(s.tx, v.owner);
    await verifySignature(owner.signingKey, member.proof, grantMessage(id, owner, member));
    if (item)
      requireThat(
        !(await s.tx.first("SELECT 1 FROM vault_erasures WHERE vault=$1 AND kind='item' AND target=$2", id, item)),
        410,
      );
    const eligible = await s.tx.rows<{ id: string }>(
      `SELECT id FROM vault_revisions WHERE vault=$1 AND ($2::uuid IS NULL OR item=$2)
       AND ($3 OR is_head) AND ciphertext IS NOT NULL`,
      id,
      item,
      member.history,
    );
    requireThat(!item || eligible.length > 0, 404);
    requireThat(
      exactSet(
        new Set(eligible.map((r) => r.id)),
        boxes.map((b) => b.revision),
      ),
      409,
    );
    const access = await s.tx.first<{ id: string }>(
      'INSERT INTO vault_grants (vault,recipient,item,writable,history,proof) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      id,
      recipient,
      item,
      member.write,
      member.history,
      member.proof,
    );
    requireThat(access, 409);
    await s.tx.rows(
      `INSERT INTO vault_boxes (vault,revision,access_id,box)
       SELECT $1,revision,$2,box FROM jsonb_to_recordset($3::jsonb) AS incoming(revision uuid,box text)`,
      id,
      access.id,
      JSON.stringify(boxes),
    );
    // History includes erased nodes, so parents of erased heads never look current again.
    if (member.history)
      await s.tx.rows(
        `INSERT INTO vault_boxes (vault,revision,access_id)
       SELECT vault,id,$2 FROM vault_revisions WHERE vault=$1 AND ciphertext IS NULL
         AND ($3::uuid IS NULL OR item=$3)`,
        id,
        access.id,
        item,
      );
  } else {
    requireThat(removed, 404);
    s.changed.add(recipient);
  }
  await s.tx.rows('UPDATE vaults SET epoch=epoch+1 WHERE id=$1', id);
  await audit(s, id, grant ? 'grant' : 'revoke', recipient, item);
  return { epoch: v.epoch + 1 };
}
