import { siteLink } from '../../paths/site-link';
import { accountSelector } from '../identity-lookup';
import { routedId } from '../reference';
import { readWithin } from '../management/read-deadline';
import type { Request, Response } from './contract';

/** Resolve a profile locally. Only the handle or explicit account ID goes to the authenticated reviewer. */
export function publishingRecipient(input: string, origin: string): string | null {
  const value = input.trim();
  if (value.length > 2048) return null;
  const direct = accountSelector(value);
  if (direct) return 'ids' in direct ? direct.ids : '@' + direct.handle;
  const profile = siteLink(value, origin);
  const handle = profile?.parts[0];
  if (!profile || profile.parts.length !== 1 || !handle?.startsWith('@')) return null;
  const parsed = accountSelector(handle);
  return parsed && 'handle' in parsed ? '@' + parsed.handle : null;
}

export function destinationId(text: string, kind: 'realm' | 'thread', origin: string): string | null {
  const value = text.trim();
  if (routedId(value)) return value;
  if (value.length > 2048) return null;
  const link = siteLink(value, origin);
  // Grants are scoped to this site's discussion or Realm, never an individual Post in a shared link.
  if (!link || new URL(value, origin).origin !== origin) return null;
  const [resource, id] = link.parts;
  if (resource !== (kind === 'thread' ? 'threads' : 'realms')) return null;
  if (link.parts.length > (kind === 'thread' ? 3 : 2)) return null;
  return routedId(id) ? id : null;
}

export async function requestPublishing(
  viewer: string,
  token: string,
  request: Request,
  caller?: AbortSignal,
): Promise<Response> {
  try {
    return await readWithin(
      async (signal) => {
        const { publishingAccess } = await import('./actions');
        signal.throwIfAborted();
        return publishingAccess({ data: { viewer, request }, signal, headers: { 'X-CSRF-Token': token } });
      },
      caller,
      20_000,
    );
  } catch {
    return { state: request.op === 'grant' || request.op === 'revoke' ? 'uncertain' : 'unavailable' };
  }
}
