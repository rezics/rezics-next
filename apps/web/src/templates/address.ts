import type { TemplateQuery } from '@rezics/document/template-library';

export type GalleryAddress = TemplateQuery & { new?: '1'; invalid?: '1' };
export type DetailAddress = { revision?: string; before?: string; invalid?: '1' };
export const languageCode = /^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/;
export const templateId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const queryLimit = 200;

function token(value: unknown, max: number) {
  if (typeof value === 'string' && value.trim().length <= max && !/[\u0000-\u001f\u007f]/u.test(value))
    return value.trim();
  return null;
}

/** Never silently change a private or Realm selection into a public search. */
export function galleryAddress(input: Record<string, unknown>): GalleryAddress {
  if (input.invalid !== undefined) return { invalid: '1' };
  const out: GalleryAddress = {};
  const { scope, kind, sort } = input;
  if (scope === 'public' || scope === 'mine' || scope === 'saved' || scope === 'realm') out.scope = scope;
  else if (scope !== undefined) return { invalid: '1' };
  if (kind === 'board' || kind === 'document') out.kind = kind;
  else if (kind !== undefined) return { invalid: '1' };
  if (sort === 'popular' || sort === 'recent' || sort === 'recommended') out.sort = sort;
  else if (sort !== undefined) return { invalid: '1' };
  for (const field of ['subjectId', 'realmId', 'ownerId'] as const) {
    const value = input[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !templateId.test(value)) return { invalid: '1' };
    out[field] = value;
  }
  if ((scope === 'realm') !== !!out.realmId) return { invalid: '1' };
  for (const [key, limit] of [
    ['q', queryLimit],
    ['tag', 48],
    ['language', 35],
    ['cursor', 4096],
  ] as const) {
    if (input[key] === undefined) continue;
    const value = token(input[key], limit);
    if (value === null || (key === 'cursor' && !value) || (key === 'language' && value && !languageCode.test(value)))
      return { invalid: '1' };
    if (value) out[key] = value;
  }
  if (input.new === '1') out.new = '1';
  else if (input.new !== undefined) return { invalid: '1' };
  return out;
}

/** Keep query values as strings until the read. The shared URL serializer drops numbers. */
export function detailAddress(input: Record<string, unknown>): DetailAddress {
  if (input.invalid !== undefined) return { invalid: '1' };
  const result: DetailAddress = {};
  for (const name of ['revision', 'before'] as const) {
    const raw = input[name];
    if (raw === undefined) continue;
    if (typeof raw !== 'string' || !/^[1-9]\d*$/.test(String(raw)) || +raw > 2147483647) return { invalid: '1' };
    result[name] = raw;
  }
  return result;
}

export function galleryHref(locale: string, query: GalleryAddress = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && key !== 'invalid') params.set(key, String(value));
  return `/${locale}/templates${params.size ? `?${params}` : ''}`;
}

export function detailHref(locale: string, id: string, revision?: number, before?: number) {
  const params = new URLSearchParams();
  if (revision) params.set('revision', String(revision));
  if (before) params.set('before', String(before));
  return `/${locale}/templates/${encodeURIComponent(id)}${params.size ? `?${params}` : ''}`;
}

/** Only parse locally issued version links. The normal read still authorizes that exact revision. */
export function sharedTemplate(input: string, origin: string) {
  try {
    const link = new URL(input.trim(), origin);
    if ((link.origin !== origin && link.origin !== 'https://rezics.com') || link.username || link.password) return null;
    const path = link.pathname.match(/^\/(?:[a-zA-Z-]+\/)?templates\/([^/]+)\/?$/);
    const id = path?.[1];
    const revisions = link.searchParams.getAll('revision');
    if (!id || !templateId.test(id) || revisions.length !== 1) return null;
    const { revision } = detailAddress({ revision: revisions[0] });
    return revision ? { id, revision: Number(revision) } : null;
  } catch {
    return null;
  }
}
