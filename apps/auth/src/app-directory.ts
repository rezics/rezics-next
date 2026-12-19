import { directoryAppTarget, isDirectoryAppId, validDirectoryApp, type DirectoryApp } from '@rezics/auth-contract';
import { readJsonBounded } from './private-auth-json';
import { privateAuthRead } from './private-auth-read';

export type DirectoryPage = { apps: DirectoryApp[]; next: string | null };
export type DirectoryFailure = 'limited' | 'unavailable' | 'withdrawn';
type DirectoryRequest = { after: string | null } | { appId: string };
export type DirectorySource = (
  request: DirectoryRequest,
  signal: AbortSignal,
) => Promise<DirectoryPage | DirectoryFailure>;

// Only a bare directory URL selects a scan. The public API's batch form is never a page target.
export function directorySelection(search: string) {
  if (!search) return { kind: 'directory' } as const;
  const appId = search.slice('?app_id='.length);
  if (isDirectoryAppId(appId) && directoryAppTarget(appId) === '/apps' + search)
    return { kind: 'detail', appId } as const;
  return { kind: 'invalid' } as const;
}

function record(value: unknown, size: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === size;
}

function directoryPage(body: unknown, request: DirectoryRequest): DirectoryPage | 'unavailable' {
  if (!record(body, 2)) return 'unavailable';
  const { apps, next } = body;
  if (!Array.isArray(apps) || apps.length > ('appId' in request ? 1 : 20) || !apps.every(validDirectoryApp))
    return 'unavailable';
  if ('appId' in request) {
    if (next !== null || (apps.length && apps[0]?.app_id !== request.appId)) return 'unavailable';
    return { apps, next };
  }
  // A scan may advance past the last visible app, even when the entire page was filtered out.
  let previous = request.after ?? '';
  if (next !== null && (!isDirectoryAppId(next) || next <= previous)) return 'unavailable';
  for (const { app_id } of apps) {
    if (app_id <= previous || (next !== null && app_id > next)) return 'unavailable';
    previous = app_id;
  }
  return { apps, next };
}

export const loadDirectory: DirectorySource = (request, caller) =>
  privateAuthRead(async (signal): ReturnType<DirectorySource> => {
    const detail = 'appId' in request;
    const id = detail ? request.appId : request.after;
    if ((detail || id !== null) && !isDirectoryAppId(id)) return 'unavailable';
    const query = detail ? '?app_id=' + id : id ? '?after=' + id : '';
    const response = await fetch('/connect/apps' + query, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 429) return 'limited';
      if ([401, 403, 404, 410].includes(response.status)) return 'withdrawn';
      return 'unavailable';
    }
    return directoryPage(await readJsonBounded(response, (detail ? 4 : 48) * 1024, signal), request);
  }, caller);
