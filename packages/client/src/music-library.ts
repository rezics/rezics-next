import {
  MUSIC_CHUNK_BYTES,
  MUSIC_LICENSES,
  MUSIC_MAX_BYTES,
  type MusicRequest,
  type MusicResponse,
  type MusicRelease,
  type MusicSubmission,
} from '@rezics/operations/music';

export type MusicCall = <K extends keyof MusicRequest>(
  operation: K,
  input: MusicRequest[K],
  key?: string,
) => Promise<MusicResponse[K]>;

export async function musicDigest(file: Blob | Uint8Array<ArrayBuffer>) {
  if (file instanceof Blob && (file.size < 1 || file.size > MUSIC_MAX_BYTES))
    throw new RangeError('Invalid audio length');
  const bytes = file instanceof Blob ? await file.arrayBuffer() : file;
  if (bytes.byteLength === 0 || bytes.byteLength > MUSIC_MAX_BYTES) throw new RangeError('Invalid audio length');
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex();
}

function checkRelease(item: MusicRelease) {
  if (
    !Number.isSafeInteger(item.byteCount) ||
    item.byteCount <= 0 ||
    item.byteCount > MUSIC_MAX_BYTES ||
    !Object.hasOwn(MUSIC_LICENSES, item.license) ||
    !/^[0-9a-f]{64}$/.test(item.sha256)
  )
    throw new Error('Invalid release');
}

/** Resume at the acknowledged boundary with the same file. A lost acknowledgement can replay one chunk. */
export async function sendRecording(
  call: MusicCall,
  submission: MusicSubmission,
  file: Blob,
  signal: AbortSignal,
  progress: (row: MusicSubmission) => void = () => {},
) {
  checkRelease(submission);
  if (file.size !== submission.byteCount || (await musicDigest(file)) !== submission.sha256)
    throw new Error('Select the original file');
  let row = submission;
  while (row.state === 'uploading' && row.nextIndex * MUSIC_CHUNK_BYTES < file.size) {
    signal.throwIfAborted();
    const index = row.nextIndex;
    const start = index * MUSIC_CHUNK_BYTES;
    const bytes = new Uint8Array(await file.slice(start, start + MUSIC_CHUNK_BYTES).arrayBuffer());
    signal.throwIfAborted();
    row = await call('upload', { id: row.id, index, base64: bytes.toBase64() }, 'music-' + row.id + '-' + index);
    if (row.id !== submission.id || row.nextIndex <= index || row.sha256 !== submission.sha256)
      throw new Error('Unexpected upload response');
    progress(row);
  }
  signal.throwIfAborted();
  if (row.state === 'uploading') row = await call('submit', { id: row.id }, 'music-' + row.id + '-submit');
  signal.throwIfAborted();
  if (row.id !== submission.id || row.sha256 !== submission.sha256 || row.state === 'uploading')
    throw new Error('Unconfirmed submission');
  progress(row);
  return row;
}

export async function readRecording(
  call: MusicCall,
  item: MusicRelease,
  signal: AbortSignal,
  preview = false,
  onProgress?: (fraction: number) => void,
) {
  checkRelease(item);
  const bytes = new Uint8Array(item.byteCount);
  for (let start = 0, index = 0; start < bytes.length; start += MUSIC_CHUNK_BYTES, index++) {
    signal.throwIfAborted();
    const reply = await call('read', { id: item.id, index, ...(preview && { preview: true }) });
    signal.throwIfAborted();
    const part = Uint8Array.fromBase64(reply.base64);
    if (
      reply.index !== index ||
      reply.sha256 !== item.sha256 ||
      part.length !== Math.min(bytes.length - start, MUSIC_CHUNK_BYTES)
    )
      throw new Error('Recording changed');
    bytes.set(part, start);
    onProgress?.((start + part.length) / bytes.length);
  }
  if ((await musicDigest(bytes)) !== item.sha256) throw new Error('Audio verification failed');
  signal.throwIfAborted();
  return bytes;
}

export function recordingCredits(item: MusicRelease) {
  return [
    item.title,
    item.attribution,
    item.source,
    item.license + ' ' + MUSIC_LICENSES[item.license],
    'Recording ' + item.recordingId,
    'Asset version ' + item.versionId,
  ].join('\n');
}

/** Export only the public grant and the bytes it describes. Extra queue fields are never serialized. */
export async function downloadRecording(call: MusicCall, item: MusicRelease, signal: AbortSignal) {
  const bytes = await readRecording(call, item, signal);
  const { zipSync, strToU8 } = await import('fflate');
  const {
    id,
    recordingId,
    versionId,
    title,
    attribution,
    source,
    license,
    mediaType,
    byteCount,
    sha256,
    sampleRate,
    duration,
    channels,
    loopMode,
    loopStartFrame,
    loopEndFrame,
    bpm,
  } = item;
  const terms = MUSIC_LICENSES[license];
  const filename = 'track.' + (mediaType === 'audio/wav' ? 'wav' : 'mp3');
  const metadata = {
    id,
    recordingId,
    versionId,
    title,
    attribution,
    source,
    license,
    terms,
    filename,
    mediaType,
    byteCount,
    sha256,
    sampleRate,
    duration,
    channels,
    bpm,
    loopMode,
    loopStartFrame,
    loopEndFrame,
    downloadedAt: new Date().toISOString(),
  };
  signal.throwIfAborted();
  return zipSync(
    {
      [filename]: bytes,
      'LICENSE.txt': strToU8(
        [
          license,
          terms,
          license === 'CC-BY-4.0' ? 'Give credit, link the license and indicate changes.' : 'Public domain dedication.',
          'Keep the original notice. Check third-party rights separately.',
        ].join('\n'),
      ),
      'CREDITS.txt': strToU8(recordingCredits(item)),
      'rezics.json': strToU8(JSON.stringify(metadata, null, 2)),
    },
    { level: 0 },
  );
}
