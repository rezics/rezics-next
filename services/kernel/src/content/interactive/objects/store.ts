import { createHash } from 'node:crypto';
import { MAX_INTERACTIVE_OUTPUT_BYTES } from '@rezics/interactive-web';
import { INTERACTIVE_CHUNK_BYTES } from '@rezics/operations/interactive-post';
import { ProblemError } from '../../../http/problem-error.ts';
import { unavailable } from '../../video/model.ts';
import type { ObjectDependencies, Part } from './model.ts';
import { createPrivateObjectStore } from '../../files/object-store.ts';
import { privateObjectKey, type FileStore } from '../../files/objects.ts';
import { LOCAL_MEDIA_MAX_OBJECT_BYTES, LOCAL_MEDIA_ROOT } from '../../local-media.ts';
import { MediaStorageError } from '../../r2-transport.ts';
import type { ContentStorageConfig } from '../../work-config.ts';

export type InteractiveStore = FileStore;
export const runtimeSlot = -1;

export function interactiveObjectKey(id: string, index: number) {
  return privateObjectKey(index === runtimeSlot ? 'i' : 'is', id);
}

export function sha256(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The runtime endpoint cannot select source parts, even for the same package. */
export function createInteractiveStore(
  config: ContentStorageConfig,
  transport: (request: Request) => Promise<Response> = (request) => fetch(request),
): InteractiveStore {
  const output = createPrivateObjectStore(config, transport, { prefix: 'i', limit: MAX_INTERACTIVE_OUTPUT_BYTES });
  const source = createPrivateObjectStore(config, transport, { prefix: 'is', limit: INTERACTIVE_CHUNK_BYTES });
  const store = (key: string) => (key.startsWith('i/') ? output : source);
  return {
    put(key, bytes) {
      return store(key).put(key, bytes);
    },
    remove(key) {
      return store(key).remove(key);
    },
    async read(key, size, digest) {
      const bytes = await store(key).read(key, size, digest);
      if (bytes.byteLength !== size || sha256(bytes) !== digest) throw new MediaStorageError();
      return bytes;
    },
  };
}

/** Verify even when using an injected provider. No database checkout spans network IO. */
export async function fetchPart(deps: ObjectDependencies, part: Part, deadline: number) {
  if (!deps.interactiveStore || Date.now() >= deadline) unavailable();
  let bytes: Uint8Array;
  try {
    bytes = await deps.interactiveStore.read(
      interactiveObjectKey(part.object_id, part.part_index),
      part.byte_count,
      part.sha256,
    );
  } catch {
    unavailable();
  }
  if (bytes.byteLength !== part.byte_count || sha256(bytes) !== part.sha256)
    throw new ProblemError('private_file_integrity');
  return bytes;
}

/** developmentMediaHandler establishes loopback and private transport authority. */
export async function localInteractiveRequest(request: Request, key: string): Promise<Response> {
  const missing = () => new Response(null, { status: 404 });
  if (request.method !== 'GET' || !key.startsWith('i/') || new URL(request.url).search || request.headers.has('range'))
    return missing();
  const rawSize = request.headers.get('x-interactive-size');
  const digest = request.headers.get('x-interactive-sha256');
  if (!rawSize || !/^[1-9]\d{0,7}$/.test(rawSize) || !digest || !/^[a-f0-9]{64}$/.test(digest)) return missing();
  const storage = createInteractiveStore({
    kind: 'local',
    root: LOCAL_MEDIA_ROOT,
    maxObjectBytes: LOCAL_MEDIA_MAX_OBJECT_BYTES,
  });
  try {
    const bytes = await storage.read(key, Number(rawSize), digest);
    return new Response(bytes.slice().buffer, {
      headers: {
        'content-type': 'application/octet-stream',
        'content-length': rawSize,
        'cache-control': 'private, no-store',
        'content-security-policy': "sandbox; default-src 'none'",
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return missing();
  }
}
