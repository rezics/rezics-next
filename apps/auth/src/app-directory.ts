import {
  developerPlatforms,
  developerPublication,
  validDeveloperName,
  validDeveloperOrganization,
  type DirectoryApp,
} from '@rezics/auth-contract';
import { readJsonBounded } from './private-auth-json';
import { privateAuthRead } from './private-auth-read';

export type DirectoryPage = { apps: DirectoryApp[]; next: string | null };
export type DirectoryFailure = 'limited' | 'unavailable' | 'withdrawn';
export type DirectorySource = (after: string | null, signal: AbortSignal) => Promise<DirectoryPage | DirectoryFailure>;

function record(value: unknown, size: number): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === size;
}

function appId(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
  );
}

// A scan may advance past the last visible app, even when the entire page was filtered out.
function directoryPage(body: unknown, after: string | null): DirectoryPage | 'unavailable' {
  if (!record(body, 2) || !Array.isArray(body.apps) || body.apps.length > 20) return 'unavailable';
  const { next } = body;
  let previous = after ?? '';
  if (next !== null && (!appId(next) || next <= previous)) return 'unavailable';
  const apps: DirectoryApp[] = [];
  for (const row of body.apps) {
    if (!record(row, 7)) return 'unavailable';
    const { app_id, name, homepage, privacy, support, organization } = row;
    const platform = developerPlatforms.find((key) => key === row.platform);
    const links = developerPublication({ homepage, privacy, support, listed: true });
    if (
      !appId(app_id) ||
      app_id <= previous ||
      (next !== null && app_id > next) ||
      typeof name !== 'string' ||
      !validDeveloperName(name) ||
      (organization !== null && !validDeveloperOrganization(organization)) ||
      !platform ||
      !links ||
      links.homepage !== homepage ||
      links.privacy !== privacy ||
      links.support !== support
    )
      return 'unavailable';
    apps.push({
      app_id,
      name,
      platform,
      organization,
      homepage: links.homepage,
      privacy: links.privacy,
      support: links.support,
    });
    previous = app_id;
  }
  return { apps, next };
}

export const loadDirectory: DirectorySource = (after, caller) =>
  privateAuthRead(async (signal): ReturnType<DirectorySource> => {
    if (after !== null && !appId(after)) return 'unavailable';
    const response = await fetch(after ? `/connect/apps?after=${after}` : '/connect/apps', {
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
    return directoryPage(await readJsonBounded(response, 48 * 1024, signal), after);
  }, caller);
