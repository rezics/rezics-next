/** Both collection removals and single-occurrence removals require the original native restore pair. */
export function collectionDeletionReceipt(headers: Headers, member: boolean) {
  const prefix = member ? 'Library-Collection-Member-Deletion-' : 'Library-Collection-Deletion-';
  const deletionId = headers.get(prefix + 'Id');
  const raw = headers.get(prefix + 'Revision');
  const revision = Number(raw);
  if (
    !deletionId ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(deletionId) ||
    String(revision) !== raw ||
    !Number.isInteger(revision) ||
    revision < 1 ||
    revision > 2_147_483_647
  )
    return;
  return { deletionId, revision };
}
