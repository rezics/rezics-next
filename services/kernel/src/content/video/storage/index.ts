import type { ContentStorageConfig } from '../../work-config.ts';
import { LOCAL_MEDIA_ROOT } from '../../local-media.ts';
import { MediaStorageError } from '../../r2-transport.ts';
import { LocalVideoStorage } from './local.ts';
import { VideoObjectConflict, type VideoStorage } from './port.ts';
import { S3VideoStorage } from './s3.ts';

export { MediaStorageError as VideoStorageError } from '../../r2-transport.ts';
export { videoKey, videoPrefix, VideoObjectConflict, type VideoObject, type VideoStorage } from './port.ts';

// Keep host paths and filesystem errors out of durable job failures and HTTP responses.
async function localOperation<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof VideoObjectConflict || error instanceof RangeError) throw error;
    throw new MediaStorageError();
  }
}

export function createVideoStorage(
  config: ContentStorageConfig | null,
  transport: (request: Request) => Promise<Response> = (request) => fetch(request),
): VideoStorage {
  if (!config) {
    const absent = async (): Promise<never> => {
      throw new MediaStorageError();
    };
    return { head: absent, read: absent, put: absent, list: absent, purge: absent };
  }
  if (config.kind === 'r2') return new S3VideoStorage({ ...config, fetch: transport });
  if (config.root !== LOCAL_MEDIA_ROOT) throw new RangeError('Invalid local video root');
  const local = new LocalVideoStorage();
  return {
    head: (key) => localOperation(local.head(key)),
    read: (key, options) => localOperation(local.read(key, options)),
    put: (key, bytes, options) => localOperation(local.put(key, bytes, options)),
    list: (prefix, cursor, limit) => localOperation(local.list(prefix, cursor, limit)),
    purge: (prefix, cursor, limit) => localOperation(local.purge(prefix, cursor, limit)),
  };
}
