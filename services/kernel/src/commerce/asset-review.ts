import { createHash } from 'node:crypto';
import { constants, copyFileSync, mkdirSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { approved, assetInventorySchema, shopChunkBytes, type Approval } from './asset-shop-contract.ts';
import { validateOffer } from './asset-shop-model.ts';
import { loadStock } from './asset-shop-stock.ts';
import { submissionStamp } from './asset-submissions.ts';

/** Local reviewer only. Prepare a fresh, unpublished inventory without touching the running host.
 * On failure the operator's old directory remains authoritative. */
export async function reviewAssetSubmission(
  pool: Pool,
  config: { directory: string; bookId: string },
  submissionId: string,
  stamp: string,
  output: string,
) {
  const { bookId, directory } = config;
  if (!bookId.startsWith('test:') || process.env.NODE_ENV !== 'development')
    throw new Error('Development review only.');
  const { inventory, files } = loadStock(directory);
  const client = await pool.connect();
  let created = false;
  try {
    await client.query('BEGIN');
    const draft = (
      await client.query<{ owner_id: string; proposal: Approval; stamp: string; accepted: string[] }>(
        `SELECT owner_id,proposal,stamp,accepted FROM commerce.test_asset_submission
       WHERE book_id=$1 AND submission_id=$2 AND NOT withdrawn AND received=capacity FOR SHARE`,
        [bookId, submissionId],
      )
    ).rows[0];
    if (
      !draft ||
      draft.stamp !== stamp ||
      !Value.Check(approved, draft.proposal) ||
      stamp !== submissionStamp(bookId, inventory, draft.proposal) ||
      draft.owner_id !== draft.proposal.creators[0]!.accountId ||
      draft.proposal.active ||
      draft.proposal.creators.some((row) => !draft.accepted.includes(row.accountId))
    )
      throw new Error('Incomplete, changed or unsigned submission.');
    const proposal = draft.proposal;
    validateOffer(proposal, new Set(inventory.offers.map((row) => row.id)));
    if (inventory.offers.some((row) => row.id === proposal.id)) throw new Error('Choose a fresh offer ID.');
    const next = { ...inventory, offers: [...inventory.offers, proposal] };
    const manifest = JSON.stringify(next, null, 2) + '\n';
    if (!Value.Check(assetInventorySchema(), next) || Buffer.byteLength(manifest) > 256 * 1024)
      throw new Error('Invalid or full inventory.');
    mkdirSync(output, { mode: 0o700 });
    created = true;
    for (const sha of files.keys())
      copyFileSync(join(directory, sha), join(output, sha), constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    for (const { sha256, size } of proposal.files) {
      const checksum = createHash('sha256');
      const handle = files.has(sha256) ? null : await open(join(output, sha256), 'wx', 0o600);
      try {
        for (let offset = 0; offset < size;) {
          const batch = await client.query<{ byte_offset: string; body: Buffer }>(
            `SELECT byte_offset,body FROM commerce.test_asset_upload WHERE book_id=$1 AND submission_id=$2
             AND sha256=$3 AND byte_offset>=$4 ORDER BY byte_offset LIMIT 16`,
            [bookId, submissionId, sha256, offset],
          );
          if (!batch.rowCount) throw new Error('Missing upload.');
          for (const row of batch.rows) {
            if (Number(row.byte_offset) !== offset || row.body.length !== Math.min(shopChunkBytes, size - offset))
              throw new Error('Incomplete upload.');
            checksum.update(row.body);
            if (handle) await handle.writeFile(row.body);
            offset += row.body.length;
          }
        }
      } finally {
        await handle?.close();
      }
      if (checksum.digest('hex') !== sha256) throw new Error('Submitted bytes do not match the reviewed pins.');
    }
    writeFileSync(join(output, 'store.json.pending'), manifest, { flag: 'wx', mode: 0o600 });
    await client.query('COMMIT');
    renameSync(join(output, 'store.json.pending'), join(output, 'store.json'));
    return loadStock(output);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (created) rmSync(output, { force: true, recursive: true });
    throw error;
  } finally {
    client.release();
  }
}
