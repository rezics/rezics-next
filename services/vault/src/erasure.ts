import {
  closeSync,
  fsyncSync,
  linkSync,
  openSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { authorization, type Destruction } from '@rezics/vault/protocol';
import { clearEmergency } from './emergency.ts';
import { audit, lockVault, requireThat, verifySignature, type Query, type Session } from './store.ts';

type Receipt = { request: Destruction; signature: string; owner: string; device: string; destroyKey: string };
const filename = ({ request: r }: Receipt) => r.vault + '.' + r.id + '.json';

function verify(entry: Receipt) {
  return verifySignature(entry.destroyKey, entry.signature, authorization(entry.request));
}

async function applied(tx: Query, entry: Receipt) {
  const prior = await tx.first<{ signature: string; owner: string; destroy_key: string }>(
    'SELECT signature,owner,destroy_key FROM vault_erasures WHERE vault=$1 AND id=$2',
    entry.request.vault,
    entry.request.id,
  );
  if (!prior) return false;
  requireThat(
    prior.signature === entry.signature && prior.owner === entry.owner && prior.destroy_key === entry.destroyKey,
    409,
  );
  return true;
}

async function apply(s: Session, entry: Receipt) {
  const { vault, id, kind, target } = entry.request;
  await s.tx.rows(
    'INSERT INTO vault_erasures (vault,id,kind,target,owner,destroy_key,signature) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    vault,
    id,
    kind,
    target,
    entry.owner,
    entry.destroyKey,
    entry.signature,
  );
  await audit(s, vault, 'destroy-' + kind, target);
  if (kind === 'vault') {
    await clearEmergency(s.tx, { ...s, vault });
    await s.tx.rows('DELETE FROM vault_objects WHERE vault=$1', vault);
    await s.tx.rows('DELETE FROM vault_commits WHERE vault=$1', vault);
    await s.tx.rows('DELETE FROM vault_grants WHERE vault=$1', vault);
    await s.tx.rows('UPDATE vaults SET destroyed=true,epoch=epoch+1 WHERE id=$1', vault);
    return;
  }
  const field = kind === 'item' ? 'item' : 'id';
  // Erase a file version only with its last retained reference. A replay can
  // also find a staged upload in a backup that predates the first commit.
  await s.tx.rows(
    kind === 'item'
      ? 'DELETE FROM vault_objects WHERE vault=$1 AND item=$2'
      : `DELETE FROM vault_objects o WHERE o.vault=$1
           AND (o.revision=$2 OR o.revision=(SELECT file_version FROM vault_revisions WHERE vault=$1 AND id=$2))
           AND (o.touched IS NOT NULL OR NOT EXISTS (
             SELECT 1 FROM vault_revisions r WHERE r.vault=o.vault AND r.file_version=o.revision AND r.id<>$2
           ))`,
    vault,
    target,
  );
  // Keep edges and prior visibility, without any ciphertext or decryption envelope.
  await s.tx.rows(
    `WITH purged AS (
       UPDATE vault_revisions SET ciphertext=NULL,chunks=NULL,file_version=NULL,is_head=false
       WHERE vault=$1 AND ${field}=$2 RETURNING seq,ordinal
     )
     UPDATE vault_boxes SET box=NULL WHERE vault=$1 AND (seq,ordinal) IN (SELECT seq,ordinal FROM purged)`,
    vault,
    target,
  );
  if (kind === 'item') await s.tx.rows('DELETE FROM vault_grants WHERE vault=$1 AND item=$2', vault, target);
  await s.tx.rows('UPDATE vaults SET epoch=epoch+1 WHERE id=$1', vault);
}

export async function destroy(s: Session, vault: string, request: Destruction, signature: string) {
  requireThat(
    request.vault === vault && (request.kind === 'vault' ? request.target === vault : request.target !== vault),
  );
  const v = await lockVault(s, vault, 'destroy');
  requireThat(v.owner === s.actor, 403);
  const entry = { request, signature, owner: s.actor, device: s.device, destroyKey: v.destroyKey };
  await verify(entry);
  if (await applied(s.tx, entry)) return { ok: true };
  requireThat(!v.destroyed, 410);
  requireThat(v.head === request.head, 409);
  if (request.kind !== 'vault') {
    const field = request.kind === 'item' ? 'item' : 'id';
    const version = await s.tx.first<{ is_head: boolean }>(
      `SELECT is_head FROM vault_revisions WHERE vault=$1 AND ${field}=$2 AND ciphertext IS NOT NULL LIMIT 1`,
      vault,
      request.target,
    );
    requireThat(version, 410);
    requireThat(request.kind !== 'revision' || !version.is_head, 409);
  }
  await apply(s, entry);
  // From this point a rollback or ambiguous commit must force startup replay.
  s.tx.irreversible = true;
  persist(filename(entry), JSON.stringify(entry));
  return { ok: true };
}

// A separate durable volume remains authoritative when PostgreSQL rolls back to an old backup.
// Publish complete, fsynced files with no replacement. A crash may leave an unlinked intent staged.
function directory() {
  const path = process.env.VAULT_JOURNAL;
  if (!path) throw Error('Missing VAULT_JOURNAL');
  return path;
}

function persist(name: string, value: string) {
  const root = directory();
  const staged = join(root, '.staged-' + crypto.randomUUID());
  const fd = openSync(staged, 'wx', 0o600);
  try {
    writeFileSync(fd, value);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  linkSync(staged, join(root, name));
  unlinkSync(staged);
  const dir = openSync(root, 'r');
  try {
    fsyncSync(dir);
  } finally {
    closeSync(dir);
  }
}

export async function reconcile(tx: Query) {
  const root = directory();
  const files = readdirSync(root);
  const existing = await tx.first<{ installation: string }>('SELECT installation FROM vault_journal');
  if (!files.includes('installation')) {
    requireThat(!existing && files.length === 0 && !(await tx.first('SELECT 1 FROM vault_profiles LIMIT 1')), 503);
    persist('installation', crypto.randomUUID());
  }
  const installation = readFileSync(join(root, 'installation'), 'utf8');
  if (existing) requireThat(existing.installation === installation, 503);
  else await tx.rows('INSERT INTO vault_journal (installation) VALUES ($1)', installation);

  const receipts = files.filter((file) => file.endsWith('.json'));
  for (const file of receipts) {
    const entry: Receipt = JSON.parse(readFileSync(join(root, file), 'utf8'));
    requireThat(filename(entry) === file, 503);
    await verify(entry);
    if (await applied(tx, entry)) continue;
    const v = await tx.first<{ owner: string; destroy_key: string }>(
      'SELECT owner,destroy_key FROM vaults WHERE id=$1 FOR UPDATE',
      entry.request.vault,
    );
    requireThat(!v || (v.owner === entry.owner && v.destroy_key === entry.destroyKey), 503);
    // The backup may predate the target. Record its identity anyway to fence later uploads.
    await apply({ tx, actor: entry.owner, device: entry.device, changed: new Set() }, entry);
  }
  const count = await tx.first<{ n: string }>('SELECT count(*) AS n FROM vault_erasures');
  requireThat(Number(count?.n) === receipts.length, 503);
}
