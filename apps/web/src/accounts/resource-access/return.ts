import type { AccessSnapshot } from './data';

type Resource = AccessSnapshot['resource'];

/** Keep a reading window or the exact Community workspace. Its owner validates the inner coordinates again. */
export function accessSource(value: unknown, resource: Resource, locale: string) {
  if (
    typeof value !== 'string' ||
    !value.startsWith(`/${locale}/`) ||
    value.length > 32768 ||
    /[\\\u0000-\u0020\u007f#]/u.test(value)
  )
    return;
  const path = value.split('?')[0];
  const id = encodeURIComponent(resource.id);
  const query = new URL(value, 'https://rezics.invalid').searchParams;
  if (resource.type === 'community.realm' && path === `/${locale}/realms/${id}/manage`) {
    if (query.get('section') !== 'community' || query.size !== new Set(query.keys()).size) return;
    for (const key of query.keys()) if (key !== 'section' && key !== 'from') return;
    const from = query.get('from');
    if (from && !from.startsWith(`/${locale}/realms/`)) return;
    return value;
  }
  if (resource.type === 'library.collection' && path === `/${locale}/collections/${id}`) {
    for (const key of query.keys()) {
      if (!['cursor', 'type', 'layout', 'returnTo'].includes(key) && !/^[frl]\.[a-zA-Z0-9:_.-]{1,128}$/u.test(key))
        return;
    }
    return value;
  }
}

export function accessDestination(resource: Resource | undefined, from: unknown, locale: string) {
  if (resource && from === `/${locale}/platform/staff?view=permissions`)
    return { kind: 'staff', href: from } as const;
  const source = resource && accessSource(from, resource, locale);
  if (resource?.type === 'community.realm') {
    return source
      ? ({ kind: 'management', href: source } as const)
      : ({ kind: 'realm', href: `/${locale}/realms/${encodeURIComponent(resource.id)}` } as const);
  }
  if (resource?.type === 'library.collection')
    return { kind: 'collection', href: source ?? `/${locale}/collections/${encodeURIComponent(resource.id)}` } as const;
  if (resource?.id === '00000000-0000-8000-8000-000000000000')
    return { kind: 'exposure', href: `/${locale}/platform/exposure` } as const;
  return { kind: 'accounts', href: `/${locale}/accounts` } as const;
}
