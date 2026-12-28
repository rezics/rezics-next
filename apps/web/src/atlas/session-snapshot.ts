import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner, cachedBrowserSession } from '../reader/lifetime/index';

export type AtlasReaderIdentity = { locale: string; expectedReader: string | null };

export function atlasSession(owner: ReturnType<typeof browserSessionOwner.getSnapshot>, mounted: boolean) {
  const session = owner.client ? cachedBrowserSession(owner.client) : null;
  const signed = session?.state === 'signed-in' ? session : null;
  const reader = signed?.subject ?? null;
  const locale = getLocale();
  return {
    reader,
    identity: JSON.stringify([owner.revision, reader, locale]),
    csrf: signed?.csrfToken,
    who: { locale, expectedReader: reader },
    ready: mounted && session?.state !== 'unknown',
  };
}
export function currentAtlasSession() {
  return atlasSession(browserSessionOwner.getSnapshot(), typeof window !== 'undefined');
}
