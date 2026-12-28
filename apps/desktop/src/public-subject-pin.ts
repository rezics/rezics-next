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

export function pinMenuId(pin: WorkspacePin) {
  return 'subject:' + pin.locale + ':' + pin.id;
}

function menuTitle(encoded: string | null) {
  if (!encoded || encoded.length > 576) return;
  try {
    const title = decodeURIComponent(encoded)
      .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
      .trim();
    if (!title || Array.from(title).length > 48) return;
    return title.replaceAll('&', '&&');
  } catch {
    // A malformed optional label cannot affect admission.
    return;
  }
}

// The native menu receives text only. Keep labels separate from the workspace checkpoint.
export function pinMenuEntries(pins: readonly WorkspacePin[], titles: ReadonlyMap<string, string>, locale = 'en') {
  const languages = new Intl.DisplayNames([locale], { type: 'language' });
  const rows = pins.map((pin) => {
    const id = pinMenuId(pin);
    const title = titles.get(id);
    const language = languages.of(pin.locale) ?? pin.locale;
    const label = title ? title + ' · ' + language : language;
    return { pin, id, label, title, key: label.normalize('NFKC').toLowerCase() };
  });
  return rows.map(({ pin, id, label, title, key }) => {
    const peers = rows.filter((other) => other.key === key && other.id !== id);
    if (!title || peers.length) {
      const suffix = pin.id.slice(-8);
      // Include the first differing character for each otherwise identical pair.
      // A differing leading digit must never expand a native label to an entire UUID.
      const positions = new Set<number>();
      for (const { pin: other } of peers) {
        if (!other.id.endsWith(suffix)) continue;
        const index = [...pin.id].findIndex((digit, index) => digit !== other.id[index]);
        if (index >= 0) positions.add(index);
      }
      const prefix = [...positions]
        .sort((a, b) => a - b)
        .map((index) => pin.id[index])
        .join('');
      label += ' · ' + (prefix ? prefix + '…' : '') + suffix;
    }
    return { pin, id, label };
  });
}

type PinCheck = { status: 'public'; title: string | undefined } | { status: 'concealed' | 'unavailable' };

export async function checkPublicSubjectPin(
  webOrigin: string,
  pin: WorkspacePin,
  signal: AbortSignal,
): Promise<PinCheck> {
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
      return { status: 'unavailable' };
    if (response.status === 204)
      return { status: 'public', title: menuTitle(response.headers.get('x-rezics-public-title')) };
    if (response.status === 404) return { status: 'concealed' };
  } catch {
    // A failed check cannot grant access or retire a pin.
  }
  return { status: 'unavailable' };
}
