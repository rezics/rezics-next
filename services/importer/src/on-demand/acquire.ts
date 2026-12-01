import { createHash } from 'node:crypto';
import { createBoundedPublicGet } from '../api/import-fetch.ts';
import { fileChunks, openedDumpIdentity, openRegularFile } from '../providers/dumps/dump-input.ts';
import { OnDemandInputError, publicCitation, RECORD_BYTE_LIMIT } from './input.ts';

export type SourceInput = (
  | { url: string; file?: never; citation?: string }
  | { file: string; url?: never; citation: string }
) & {
  recordId?: string;
};

export type AcquisitionOptions = { fetch?: typeof fetch; signal?: AbortSignal };

export type AcquiredSource = {
  recordId: string;
  citation: string;
  sha256: string;
  text: string;
};

const byteLimitError = () => new OnDemandInputError('A record can contain at most 1 MiB.');

export async function readRecordFile(path: string, signal = new AbortController().signal): Promise<Uint8Array> {
  signal.throwIfAborted();
  // This acquisition does not retain open handles between operations.
  let handle: Awaited<ReturnType<typeof openRegularFile>> | undefined;
  try {
    handle = await openRegularFile(path, { value: 0 });
    if (openedDumpIdentity(handle)!.size > RECORD_BYTE_LIMIT) throw byteLimitError();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of fileChunks(handle, signal)) {
      size += chunk.byteLength;
      if (size > RECORD_BYTE_LIMIT) throw byteLimitError();
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, size);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof OnDemandInputError) throw error;
    throw new OnDemandInputError('Could not read a stable regular file.');
  } finally {
    await handle?.close();
  }
}

export function decodeRecord(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) throw new OnDemandInputError('The record is empty.');
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new OnDemandInputError('Expected a UTF-8 text record.');
  }
}

async function fetchRecord(value: string, options: AcquisitionOptions): Promise<Uint8Array> {
  const url = new URL(publicCitation(value));
  url.hash = '';
  const get = createBoundedPublicGet({
    origin: url.origin,
    pathPrefix: '/',
    accept: '*/*',
    maxAttempts: 1,
    maxResponseBytes: RECORD_BYTE_LIMIT,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });
  let response: Response;
  try {
    response = await get(url.href, options.signal);
  } catch (error) {
    options.signal?.throwIfAborted();
    if (error instanceof RangeError) throw byteLimitError();
    throw new OnDemandInputError('Could not retrieve the HTTPS record.');
  }
  if (response.status !== 200) throw new OnDemandInputError(`The source returned HTTP ${response.status}.`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Acquire one exact text record without REZICS credentials or catalogue effects. */
export async function acquireSource(input: SourceInput, options: AcquisitionOptions = {}): Promise<AcquiredSource> {
  if ((input.url === undefined) === (input.file === undefined))
    throw new OnDemandInputError('Provide exactly one source URL or regular file.');
  const citation = publicCitation(input.citation ?? input.url);
  const recordId = input.recordId ?? citation;
  if (
    typeof recordId !== 'string' ||
    !recordId.trim() ||
    !recordId.isWellFormed() ||
    Buffer.byteLength(recordId) > 1500 ||
    /[\u0000-\u001f\u007f-\u009f]/u.test(recordId)
  )
    throw new OnDemandInputError('Expected an exact source record identifier of at most 1500 UTF-8 bytes.');
  const bytes =
    input.url !== undefined ? await fetchRecord(input.url, options) : await readRecordFile(input.file, options.signal);
  return { recordId, citation, sha256: createHash('sha256').update(bytes).digest('hex'), text: decodeRecord(bytes) };
}
