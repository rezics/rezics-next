import { createHash } from 'node:crypto';
import {
  audience,
  domainOf,
  grantMessage,
  reviewFields,
  type Batch,
  type Directory,
  type Grant,
  type Receipt,
  type Revision,
} from '@rezics/vault/protocol';
import { audit, directories, lockVault, person, requireThat, verifySignature, type Session } from './store.ts';
import { discardRevokedUploads, publishObject } from './objects.ts';

function exactSet(expected: Set<string>, supplied: string[]) {
  return expected.size === supplied.length && supplied.every((id) => expected.delete(id));
}

// Offline edits can name a non-head parent, but cannot displace an unseen or unrelated version.
async function validateLineage(s: Session, id: string, revisions: Revision[]) {
  const requested = revisions.flatMap((r) => (r.restoredFrom ? [...r.parents, r.restoredFrom] : r.parents));
  if (requested.length) {
    const visible = await s.tx.rows<{ id: string; item: string }>(
      `SELECT r.id, r.item FROM vault_revisions r WHERE r.vault=$1 AND r.id=ANY($2::uuid[])
         AND EXISTS (SELECT 1 FROM vault_boxes b JOIN vault_access g ON g.vault=b.vault AND g.id=b.access_id
           WHERE b.vault=r.vault AND b.seq=r.seq AND b.ordinal=r.ordinal AND g.recipient=$3 AND b.box IS NOT NULL)`,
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
  const receipts: Receipt[] = [];
  // Later edits can name earlier revisions in this transaction. A failure rolls back the whole group.
  for (const batch of batches) receipts.push(await append(s, directory, epoch, batch));
  return { receipts };
}

async function append(s: Session, directory: Directory, epoch: number, batch: Batch): Promise<Receipt> {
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
      JSON.stringify([
        batch.created,
        reviewFields(batch.review),
        revisions.map((r) => [r.id, r.item, r.parents, r.restoredFrom, r.ciphertext, r.fileVersion, r.chunks]),
      ]),
    )
    .digest();
  const existing = await s.tx.first<{ actor: string; digest: Buffer; seq: number }>(
    'SELECT actor,digest,seq::float8 FROM vault_commits WHERE vault=$1 AND id=$2',
    id,
    batch.id,
  );
  if (existing) {
    requireThat(existing.actor === s.actor && existing.digest.equals(digest), 409);
    return { id: batch.id, seq: existing.seq, recorded: null };
  }

  requireThat(directory.epoch === epoch, 409);
  if (batch.review) {
    const { review } = batch;
    const items = new Set(revisions.map((r) => r.item));
    requireThat(review.epoch === epoch && review.audience === (await audience(directory, items)), 412);
    if (review.through !== undefined) requireThat(review.through === directory.head, 412);
    // Validate inside the same vault lock as the insert, after idempotency.
    // Conflicting ordinary offline writes still branch, a restore must stop.
    const heads = await s.tx.rows<{ id: string; item: string }>(
      'SELECT id,item FROM vault_revisions WHERE vault=$1 AND is_head AND item=ANY($2::uuid[])',
      id,
      [...items],
    );
    const expected = new Map<string, string[]>();
    for (const item of items) expected.set(item, []);
    for (const row of heads) expected.get(row.item)!.push(row.id);
    for (const r of revisions) requireThat(exactSet(new Set(expected.get(r.item)), r.parents), 412);
  }
  for (const revision of revisions) {
    requireThat(revision.item !== id || s.actor === directory.owner, 403);
    const applicable = directory.members.filter((m) => !m.item || m.item === revision.item);
    requireThat(
      applicable.some((m) => m.id === s.actor && m.write),
      403,
    );
    requireThat(
      exactSet(
        new Set([...applicable, ...(directory.standby ?? [])].map((m) => m.id)),
        revision.keys.map((k) => k.recipient),
      ),
      409,
    );
  }
  await validateLineage(s, id, revisions);
  for (const revision of revisions) if (revision.chunks) await publishObject(s, id, revision);
  const inserted = await s.tx.first<{ seq: number; recorded: Date }>(
    `WITH tick AS (
       UPDATE vaults SET head=head+1,
         recorded=GREATEST(clock_timestamp()::timestamptz(3), recorded + interval '1 millisecond')
       WHERE id=$1 RETURNING head,recorded
     )
     INSERT INTO vault_commits (vault,seq,id,actor,device,recorded,created,digest,review)
     SELECT $1,head,$2,$3,$4,recorded,$5,$6,$7::jsonb FROM tick RETURNING seq::float8,recorded`,
    id,
    batch.id,
    s.actor,
    s.device,
    batch.created,
    digest,
    batch.review ? JSON.stringify(batch.review) : null,
  );
  requireThat(inserted, 409);
  const { seq } = inserted;
  directory.head = seq;
  const parents = revisions.flatMap((r) => r.parents);
  if (parents.length)
    await s.tx.rows(
      'UPDATE vault_revisions SET is_head=false WHERE vault=$1 AND id=ANY($2::uuid[]) AND is_head',
      id,
      parents,
    );
  await s.tx.rows(
    `INSERT INTO vault_revisions (vault,id,seq,ordinal,item,parents,restored_from,ciphertext,file_version,chunks)
     SELECT $1,(r->>'id')::uuid,$2,ord,(r->>'item')::uuid,
       ARRAY(SELECT jsonb_array_elements_text(r->'parents')::uuid),
       (r->>'restoredFrom')::uuid,r->>'ciphertext',(r->>'fileVersion')::uuid,
       CASE WHEN r ? 'chunks' THEN ARRAY(SELECT jsonb_array_elements_text(r->'chunks')) END
     FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS incoming(r,ord)`,
    id,
    seq,
    JSON.stringify(revisions),
  );
  const keys = revisions.flatMap((r, index) =>
    r.keys.map(({ recipient, box }) => ({ ordinal: index + 1, item: r.item, recipient, box })),
  );
  await s.tx.rows(
    `INSERT INTO vault_boxes (vault,seq,ordinal,access_id,box)
     SELECT $1,$3,k.ordinal,g.id,k.box
     FROM jsonb_to_recordset($2::jsonb) k(ordinal bigint,item uuid,recipient uuid,box text)
     JOIN vault_grants g ON g.vault=$1 AND g.recipient=k.recipient AND (g.item IS NULL OR g.item=k.item)`,
    id,
    JSON.stringify(keys),
    seq,
  );
  await audit(s, id, 'commit', batch.id);
  return { id: batch.id, seq, recorded: inserted.recorded.toISOString() };
}

export async function membership(
  s: Session,
  id: string,
  epoch: number,
  recipient: string,
  item: string | null,
  grant?: Grant,
  emergency?: string,
) {
  const v = await lockVault(s, id);
  requireThat(v.owner === s.actor && recipient !== v.owner, 403);
  requireThat(item !== id && id !== v.owner, 403);
  requireThat(epoch === v.epoch, 409);
  const removed =
    !emergency &&
    (await s.tx.first(
      `DELETE FROM vault_grants WHERE vault=$1 AND recipient=$2 AND item IS NOT DISTINCT FROM $3::uuid
       AND emergency IS NULL RETURNING id`,
      id,
      recipient,
      item,
    ));
  if (grant) {
    requireThat(grant.head === v.head, 409);
    const { member, boxes } = grant;
    requireThat(member.emergency === emergency, 403);
    requireThat(domainOf(v.owner) === domainOf(recipient), 403);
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
      `INSERT INTO vault_grants (vault,recipient,item,writable,history,proof,emergency)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      id,
      recipient,
      item,
      member.write,
      member.history,
      member.proof,
      emergency,
    );
    requireThat(access, 409);
    await s.tx.rows(
      `INSERT INTO vault_boxes (vault,seq,ordinal,access_id,box)
       SELECT r.vault,r.seq,r.ordinal,$2,incoming.box
       FROM jsonb_to_recordset($3::jsonb) AS incoming(revision uuid,box text)
       JOIN vault_revisions r ON r.vault=$1 AND r.id=incoming.revision`,
      id,
      access.id,
      JSON.stringify(boxes),
    );
    // History includes erased nodes, so parents of erased heads never look current again.
    if (member.history)
      await s.tx.rows(
        `INSERT INTO vault_boxes (vault,seq,ordinal,access_id)
         SELECT vault,seq,ordinal,$2 FROM vault_revisions WHERE vault=$1 AND ciphertext IS NULL
           AND ($3::uuid IS NULL OR item=$3)`,
        id,
        access.id,
        item,
      );
  } else {
    requireThat(removed, 404);
    s.changed.add(recipient);
  }
  if (removed) await discardRevokedUploads(s, id, recipient);
  await s.tx.rows('UPDATE vaults SET epoch=epoch+1 WHERE id=$1', id);
  await audit(s, id, emergency ? 'emergency-confirm' : grant ? 'grant' : 'revoke', recipient, item);
  return { epoch: v.epoch + 1 };
}
