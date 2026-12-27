import {
  atlasPath,
  atlasView,
  isAtlasSource,
  type AtlasCard,
  type AtlasQuery,
  type AtlasSource,
  type AtlasReference,
} from '@rezics/document/atlas';
import { getLocale } from '../paraglide/runtime.js';
import { browserPublicOrigin } from '../shell/origin';
import { publicCopy } from './gallery-model';
export { parseAtlasLink } from '@rezics/document/atlas';

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const invalid = { invalid: '1' } as const;

function withQuery(path: string, values: object) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined) params.set(key, String(value));
  return path + (params.size ? '?' + params.toString() : '');
}

export function atlasListHref(query: AtlasQuery = {}) {
  return withQuery('/' + getLocale() + '/atlases', query);
}
export function atlasNewHref(source?: AtlasSource, realmId?: string) {
  return withQuery('/' + getLocale() + '/atlases/new', { ...source, realmId });
}
export function atlasHref(ref: AtlasReference, mode: 'read' | 'edit' | 'copy' = 'read') {
  if (mode === 'read') return atlasPath(getLocale(), ref);
  return withQuery('/' + getLocale() + '/atlases/' + encodeURIComponent(ref.id) + '/' + mode, {
    revision: ref.revision,
    sheet: ref.sheet,
    marker: ref.marker,
    at: ref.at,
    branch: ref.branch,
    layers: ref.layers && JSON.stringify(ref.layers),
  });
}

// Copy destinations are independent of the configured Worlds host. A private return stays in its own session.
export function atlasCopyHref(atlas: AtlasCard, view: AtlasReference = { id: atlas.id, revision: atlas.revision }) {
  const released =
    publicCopy(atlas) && atlas.published !== null && (!atlas.editable || atlas.revision === atlas.published);
  return new URL(atlasHref(view), released ? browserPublicOrigin() : location.origin).href;
}

export function gallerySearch(input: Record<string, unknown>): AtlasQuery | typeof invalid {
  if (input.invalid !== undefined) return invalid;
  const out: AtlasQuery = {};
  const scope = input.scope;
  if (scope === 'public' || scope === 'mine' || scope === 'realm') out.scope = scope;
  else if (scope !== undefined) return invalid;
  for (const key of ['subjectId', 'realmId'] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !idPattern.test(value)) return invalid;
    out[key] = value;
  }
  if (out.realmId && scope === undefined) out.scope = 'realm';
  if ((out.scope === 'realm') !== !!out.realmId) return invalid;
  for (const key of ['cursor', 'q'] as const) {
    const value = input[key];
    if (value === undefined) continue;
    if (
      typeof value !== 'string' ||
      value.length > (key === 'cursor' ? 4096 : 200) ||
      /[\u0000-\u001f\u007f]/u.test(value)
    )
      return invalid;
    if (value.trim()) out[key] = value.trim();
    else if (key === 'cursor') return invalid;
  }
  return out;
}

// The route serializer keeps strings only. Validate again with the actual path ID when resolving the view.
export function viewSearch(input: Record<string, unknown>) {
  if (input.invalid !== undefined) return invalid;
  const out: Partial<Record<'sheet' | 'marker' | 'branch' | 'at' | 'revision' | 'layers', string>> = {};
  for (const key of ['revision', 'sheet', 'at', 'branch', 'marker', 'layers'] as const) {
    const raw = input[key];
    if (raw === undefined) continue;
    if (typeof raw !== 'string') return invalid;
    out[key] = raw;
  }
  return atlasView('00000000-0000-0000-0000-000000000000', out) ? out : invalid;
}

export function newSearch(
  input: Record<string, unknown>,
): (Partial<AtlasSource> & { realmId?: string }) | typeof invalid {
  const { realmId, postId, revisionId, occurrenceId } = input;
  if (
    input.invalid !== undefined ||
    (realmId !== undefined && (typeof realmId !== 'string' || !idPattern.test(realmId)))
  )
    return invalid;
  const home = realmId ? { realmId } : {};
  if (postId === undefined && revisionId === undefined && occurrenceId === undefined) return home;
  const source = { postId, revisionId, occurrenceId };
  return isAtlasSource(source) ? { ...source, ...home } : invalid;
}

export type AtlasPostLink = Pick<AtlasSource, 'postId' | 'revisionId'> & { hash?: string };

export function parseAtlasPost(input: string, origin: string, main = origin): AtlasPostLink | null {
  if (input.length > 8192) return null;
  try {
    const url = new URL(input.trim(), origin);
    if (
      (url.origin !== origin && url.origin !== main && url.origin !== 'https://rezics.com') ||
      url.username ||
      url.password
    )
      return null;
    const match = url.pathname.match(/^\/(?:[A-Za-z-]+\/)?posts\/([^/]+)\/revisions\/([^/]+)\/?$/);
    const postId = match?.[1],
      revisionId = match?.[2];
    if (!postId || !revisionId || !idPattern.test(postId) || !idPattern.test(revisionId)) return null;
    const params = new URLSearchParams(url.hash.slice(1));
    if (!params.has('map') && !params.has('marker')) return { postId, revisionId };
    // Only keep an unambiguous native map link. Resolve its ordinal against the exact admitted revision.
    if (params.size !== 2 || !params.get('map') || !params.get('marker')) return null;
    return { postId, revisionId, hash: url.hash };
  } catch {
    return null;
  }
}
