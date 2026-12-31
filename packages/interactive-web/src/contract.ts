export const MAX_INTERACTIVE_FILES = 128;
export const MAX_INTERACTIVE_EXPANDED_BYTES = 16 * 1024 * 1024;
// Includes room for the two directory records per source file.
export const MAX_INTERACTIVE_SOURCE_BYTES = MAX_INTERACTIVE_EXPANDED_BYTES + 128 * 1024;
export const MAX_INTERACTIVE_OUTPUT_BYTES = 16 * 1024 * 1024;
export const MAX_INTERACTIVE_HASHES = 48;
export const MAX_INTERACTIVE_PATH_BYTES = 240;

export type InteractiveWebFile = { path: string; bytes: Uint8Array };
export type InteractiveWebInput =
  | { html: string; css?: string; js?: string }
  | { files: readonly InteractiveWebFile[] }
  | { zip: Uint8Array };

export type InteractiveWebDigest = { byteCount: number; sha256: string };

export type InteractiveWebManifest = {
  version: 1;
  entry: 'index.html';
  source: InteractiveWebDigest;
  output: InteractiveWebDigest;
  files: (InteractiveWebDigest & { path: string; mediaType: string })[];
  scriptHashes: string[];
  styleHashes: string[];
};

export type InteractiveWebPackage = {
  source: Uint8Array<ArrayBuffer>;
  output: Uint8Array<ArrayBuffer>;
  manifest: InteractiveWebManifest;
};

export type InteractiveWebErrorCode =
  | 'invalid_archive'
  | 'invalid_path'
  | 'invalid_entry'
  | 'unsupported_type'
  | 'invalid_source'
  | 'unsupported_reference'
  | 'missing_asset'
  | 'limit_exceeded';

export class InteractiveWebError extends Error {
  constructor(
    readonly code: InteractiveWebErrorCode,
    readonly path: string,
    reason: string,
    readonly line?: number,
    readonly column?: number,
  ) {
    super(path + (line === undefined ? '' : ':' + line + ':' + (column ?? 1)) + ': ' + reason);
    this.name = 'InteractiveWebError';
  }
}

export const encoder = new TextEncoder();

export function readText(path: string, bytes: Uint8Array) {
  try {
    const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (!value.includes('\0')) return value;
  } catch {
    // Report the same error for malformed UTF-8 and binary content.
  }
  throw new InteractiveWebError('invalid_source', path, 'Use UTF-8 text without NUL characters.');
}

export function base64(bytes: Uint8Array) {
  let output = '';
  // Split at a multiple of three to keep padding confined to the last chunk.
  for (let i = 0; i < bytes.length; i += 12288) {
    output += btoa(String.fromCharCode(...bytes.subarray(i, i + 12288)));
  }
  return output;
}

export async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

export async function describe(bytes: Uint8Array<ArrayBuffer>): Promise<InteractiveWebDigest> {
  const digest = await sha256(bytes);
  return {
    byteCount: bytes.length,
    sha256: Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join(''),
  };
}
