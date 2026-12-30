import type { CommandTransaction } from '../command/command.ts';
import { registerTrash } from '../command/trash.ts';
import { ProblemError } from '../http/problem-error.ts';

export const archiveTables = {
  copy_archive: 'library.copy_archive_upload',
  library_archive_merge: 'library.library_archive_merge_upload',
} as const;

/** An explicit withdrawal addresses an exact upload. An upload may also release
 * its one occupied inspection slot, but only after the original deadline.
 * Both paths use the earlier of expiry and withdrawal for the recovery window. */
export async function withdrawArchive(
  tx: CommandTransaction,
  route: number,
  ownerId: string,
  kind: keyof typeof archiveTables,
  now: number,
  uploadId?: string,
) {
  const at = new Date(now).toISOString();
  const match = uploadId ? 'upload_id=$4::uuid' : 'expires_at<=$3::timestamptz';
  const { rows } = await tx.query<{ upload_id: string; deleted_at: string }>(
    `UPDATE ${archiveTables[kind]} SET deleted_at=LEAST(expires_at,$3::timestamptz)
     WHERE route=$1 AND account_id=$2 AND deleted_at IS NULL AND ${match}
     RETURNING upload_id,deleted_at::text`,
    uploadId ? [route, ownerId, at, uploadId] : [route, ownerId, at],
  );
  const moved = rows[0];
  if (!moved) {
    if (uploadId) throw new ProblemError('not_found');
    return;
  }
  await registerTrash(tx, { route, ownerId, kind, id: moved.upload_id, deletedAt: moved.deleted_at });
}
