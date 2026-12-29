/** A private bookmark for one edit. It conveys no publication, source or access rights. */
export type VideoPosition = {
  subjectId: string;
  timelineId: string;
  realmId?: string;
  title: string;
  positionMs: number;
  durationMs: number;
  savedAt: number;
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const identifier = (id: unknown) => typeof id === 'string' && uuid.test(id);
export const videoPositionTitleLimit = 160;

// Deletion leaves an opaque revision key. A re-encode or another appearance keeps the same key.
export async function videoPositionId(
  owner: string,
  { subjectId, timelineId }: Pick<VideoPosition, 'subjectId' | 'timelineId'>,
) {
  if (!identifier(owner) || !identifier(subjectId) || !identifier(timelineId)) throw new Error('Invalid video target');
  const bytes = new TextEncoder().encode(JSON.stringify([owner, subjectId, timelineId]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function encodeVideoPosition({
  subjectId,
  timelineId,
  realmId,
  title,
  positionMs,
  durationMs,
  savedAt,
}: VideoPosition) {
  return JSON.stringify({ subjectId, timelineId, realmId, title, positionMs, durationMs, savedAt });
}

export function decodeVideoPosition(value: string): VideoPosition | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const row: VideoPosition = JSON.parse(value);
    if (
      row &&
      identifier(row.subjectId) &&
      identifier(row.timelineId) &&
      (row.realmId === undefined || identifier(row.realmId)) &&
      typeof row.title === 'string' &&
      row.title &&
      row.title === row.title.trim() &&
      Array.from(row.title).length <= videoPositionTitleLimit &&
      !/[\u0000-\u001f\u007f]/u.test(row.title) &&
      Number.isSafeInteger(row.positionMs) &&
      row.positionMs >= 0 &&
      Number.isSafeInteger(row.durationMs) &&
      row.positionMs < row.durationMs &&
      Number.isSafeInteger(row.savedAt) &&
      row.savedAt >= 0 &&
      row.savedAt <= 8_640_000_000_000_000 &&
      encodeVideoPosition(row) === value
    )
      return row;
  } catch {
    // Malformed input cannot stand for a missing or cleared position.
  }
}

export async function validVideoPositionChange(owner: string, id: string, value: string | null) {
  if (!/^[0-9a-f]{64}$/.test(id)) return false;
  if (value === null) return true;
  const row = decodeVideoPosition(value);
  return !!row && (await videoPositionId(owner, row)) === id;
}
