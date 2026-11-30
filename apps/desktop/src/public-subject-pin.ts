import { parseSubjectLink } from './protocol';
import type { WorkspacePin, WorkspaceSubject } from './workspace-restore';

export function subjectPinAt(url: string, webOrigin: string): WorkspacePin | undefined {
  const route = parseSubjectLink(url, webOrigin);
  if (!route?.locale || route.id !== route.id.toLowerCase()) return;
  if (/[?#]/u.test(route.href) || new URL(route.href).pathname.split('/').length > 5) return;
  return { id: route.id, locale: route.locale };
}

export function sameSubjectPin(pin: WorkspacePin, subject: WorkspaceSubject | undefined): boolean {
  return pin.id === subject?.id && pin.locale === subject.locale;
}

export function pinnedSubjectUrl(webOrigin: string, pin: WorkspacePin): string {
  return `${webOrigin}/${pin.locale}/subjects/${pin.id}`;
}

export async function checkPublicSubjectPin(
  webOrigin: string,
  pin: WorkspacePin,
  signal: AbortSignal,
): Promise<'public' | 'concealed' | 'unavailable'> {
  try {
    const response = await fetch(`${webOrigin}/_desktop/public-subject/${pin.locale}/${pin.id}`, {
      method: 'HEAD',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
    });
    const cache = response.headers
      .get('cache-control')
      ?.toLowerCase()
      .split(',')
      .map((value) => value.trim());
    if (
      !cache?.includes('no-store') ||
      response.headers.get('x-rezics-public-subject') !== pin.id ||
      response.headers.get('x-rezics-public-locale') !== pin.locale
    )
      return 'unavailable';
    if (response.status === 204) return 'public';
    if (response.status === 404) return 'concealed';
  } catch {
    // A failed check cannot grant access or retire a pin.
  }
  return 'unavailable';
}
