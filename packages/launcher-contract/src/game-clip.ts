/** Local handoff only. Labels describe the user's selected work, never a grant or an upload instruction. */
export type GameClipNotes = Readonly<{
  game: string;
  subjectId: string;
  version: string;
  packageId: string;
  releaseId: string;
  guideStep: string;
  spoiler: boolean;
}>;

const headerLimit = 8192;
export const gameClipByteLimit = 32 * 1024 * 1024;
const fields = ['game', 'subjectId', 'version', 'packageId', 'releaseId', 'guideStep'] as const;

function notes(value: unknown): value is GameClipNotes {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return (
    Object.keys(data).length === fields.length + 1 &&
    typeof data.spoiler === 'boolean' &&
    fields.every((key) => {
      const text = data[key];
      return (
        typeof text === 'string' &&
        text.length <= (key === 'guideStep' ? 500 : 200) &&
        text === text.trim() &&
        !/[\p{Cc}\p{Bidi_Control}]/u.test(text)
      );
    }) &&
    !!data.game &&
    !!data.version &&
    !!data.packageId === !!data.releaseId
  );
}

export function packGameClip(metadata: GameClipNotes, video: Blob) {
  if (!notes(metadata) || !video.size || video.size > gameClipByteLimit) throw new Error('Invalid clip');
  const json = new TextEncoder().encode(JSON.stringify(metadata));
  if (json.length > headerLimit) throw new Error('Clip notes are too long');
  const prefix = new Uint8Array([82, 90, 67, 0, 0, 0]);
  new DataView(prefix.buffer).setUint16(4, json.length);
  return new Blob([prefix, json, video], { type: 'application/octet-stream' });
}

export async function unpackGameClip(file: Blob) {
  if (file.size < 11 || file.size > 6 + headerLimit + gameClipByteLimit) throw new Error('Invalid clip size');
  const prefix = new DataView(await file.slice(0, 6).arrayBuffer());
  const length = prefix.getUint16(4);
  if (prefix.getUint32(0) !== 0x525a4300 || !length || length > headerLimit) throw new Error('Invalid clip header');
  const metadata: unknown = JSON.parse(await file.slice(6, 6 + length).text());
  const video = file.slice(6 + length, file.size, 'video/webm');
  if (
    !notes(metadata) ||
    video.size < 4 ||
    video.size > gameClipByteLimit ||
    new DataView(await video.slice(0, 4).arrayBuffer()).getUint32(0) !== 0x1a45dfa3
  )
    throw new Error('Invalid clip payload');
  return { metadata, video };
}
