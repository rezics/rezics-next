import { isLibraryRef } from './portable.ts';
import type { LibraryRef } from './types.ts';

const origin = 'https://rezics.com';

export function libraryLink(ref: LibraryRef): string {
  if (!isLibraryRef(ref)) throw new Error('Invalid Library destination.');
  const url = new URL('/en/library/resources', origin);
  url.searchParams.set('scope', ref.scope);
  url.searchParams.set('resourceId', ref.resourceId);
  if (ref.targetId) url.searchParams.set('targetId', ref.targetId);
  if (ref.revision) url.searchParams.set('revision', String(ref.revision));
  return url.href;
}

export function parseLibraryLink(input: string): LibraryRef | null {
  if (typeof input !== 'string' || input.length > 1024) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (
    url.origin !== origin ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/[a-zA-Z-]{2,16}\/library\/resources\/?$/.test(url.pathname)
  )
    return null;
  const params = url.searchParams;
  const keys = [...params.keys()];
  if (keys.length !== new Set(keys).size) return null;
  const values = Object.fromEntries(params);
  if ('revision' in values && !/^[1-9][0-9]*$/.test(values.revision!)) return null;
  const ref = { ...values, ...('revision' in values ? { revision: Number(values.revision) } : {}) };
  return isLibraryRef(ref) ? ref : null;
}
