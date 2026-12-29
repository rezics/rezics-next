import { pickLanguage, UI_LOCALES } from '@rezics/composition';
import { gameAtlasLinkLimit, type GameAtlas, type GameAtlasLink, type Session } from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseSubjectId, type Instances } from './instances.ts';
import { fileInfo, writeJson } from './storage.ts';

function origin(web: URL) {
  if (web.origin === 'https://rezics.com') return web.origin;
  if (web.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(web.hostname)) return web.origin;
  throw new Error('Use the REZICS website or a local development website for Atlas links.');
}

function mapKey(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

// Only the reader route and its exact view parameters can enter local storage or leave through the browser.
function parseLink(input: unknown, base: string, fallback: string): GameAtlasLink | null {
  if (typeof input !== 'string' || input.length > gameAtlasLinkLimit) return null;
  const raw = input.trim();
  if (!/^(?:https?:\/\/|\/(?!\/))/.test(raw) || /[\\#\u0000-\u001f]/.test(raw)) return null;
  const url = URL.parse(raw, base);
  if (!url || url.origin !== base || url.username || url.password) return null;
  const path = /^\/(?:([^/]+)\/)?atlases\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/.exec(url.pathname);
  if (!path) return null;
  const locale = path[1] ?? fallback;
  if (!UI_LOCALES.some((language) => language === locale)) return null;
  const fields = ['revision', 'sheet', 'at', 'branch', 'marker', 'layers'];
  const params = url.searchParams;
  for (const [name, value] of params) {
    if (!fields.includes(name) || params.getAll(name).length !== 1 || value.includes('\uFFFD')) return null;
  }
  const revision = params.get('revision');
  if (!revision || !/^[1-9]\d{0,9}$/.test(revision) || Number(revision) > 2147483647) return null;
  const link: GameAtlasLink = { href: '', revision: Number(revision) };
  const sheet = params.get('sheet');
  if (sheet !== null) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(sheet)) return null;
    link.sheet = sheet;
  }
  const at = params.get('at');
  if (at !== null) {
    if (!/^(?:0|-?[1-9]\d{0,9})$/.test(at) || Math.abs(Number(at)) > 1_000_000_000) return null;
    link.at = Number(at);
  }
  const branch = params.get('branch');
  if (branch !== null) {
    if (!branch.trim() || branch.length > 100) return null;
    link.branch = branch;
  }
  const marker = params.get('marker');
  if (marker !== null) {
    if (!sheet || !mapKey(marker)) return null;
    link.marker = marker;
  }
  const layers = params.get('layers');
  if (layers !== null) {
    if (!sheet || layers.length > 8192) return null;
    try {
      const keys: unknown = JSON.parse(layers);
      if (!Array.isArray(keys) || keys.length > 20 || !keys.every(mapKey) || new Set(keys).size !== keys.length)
        return null;
      link.layers = keys;
    } catch {
      return null;
    }
  }
  const target = new URL('/' + locale + '/atlases/' + path[2], base);
  for (const name of ['revision', 'sheet', 'at', 'branch', 'marker'] as const) {
    if (link[name] !== undefined) target.searchParams.set(name, String(link[name]));
  }
  if (link.layers) target.searchParams.set('layers', JSON.stringify(link.layers));
  link.href = target.href;
  return link.href.length <= gameAtlasLinkLimit ? link : null;
}

export function atlasDestinations(atlas: GameAtlas | null, selection: number): Session['destinations'] {
  return atlas?.link ? [{ id: 'atlas', label: 'Open Atlas · r' + atlas.link.revision, selection }] : [];
}

export function gameAtlases(instances: Instances, web: URL, language = 'en') {
  const locale = pickLanguage(UI_LOCALES, language) ?? 'en';
  const file = (id: string) => join(instances.directory(id), 'atlas.json');
  const changed = 'The Atlas link changed. Reload it before continuing.';

  async function read(id: string): Promise<GameAtlas> {
    await instances.find(id);
    const path = file(id);
    const info = await fileInfo(path);
    if (!info) return { version: null, link: null };
    if (!info.isFile() || info.size > gameAtlasLinkLimit + 512) throw new Error('Atlas link storage is unavailable.');
    const contents = await readFile(path);
    const version = createHash('sha256').update(contents).digest('hex');
    try {
      const value = JSON.parse(contents.toString('utf8'));
      if (value?.instanceId === id) return { version, link: parseLink(value.href, origin(web), locale) };
    } catch {
      // An invalid file must neither block local play nor leak untrusted text to the renderer.
    }
    return { version, link: null };
  }

  async function set(id: string, expected: string | null, input: string | null) {
    if ((await read(id)).version !== expected) throw new Error(changed);
    if (input === null) {
      await rm(file(id), { force: true });
    } else {
      const link = parseLink(input, origin(web), locale);
      if (!link) throw new Error('Paste a REZICS Atlas reader link with an exact revision. Copy it from the open map.');
      await writeJson(file(id), { instanceId: id, href: link.href });
    }
    return read(id);
  }

  async function resolve(id: string, expected: string | null) {
    const { link, version } = await read(id);
    if (!link || version !== expected) throw new Error(changed);
    return link.href;
  }

  async function discover(id: string, expected: string | null) {
    const { subjectId } = await instances.find(id);
    if ((subjectId ?? null) !== expected) throw new Error('The linked Subject changed. Reopen the game details.');
    const target = new URL('/' + locale + '/atlases', origin(web));
    if (subjectId) target.searchParams.set('subjectId', parseSubjectId(subjectId));
    return target.href;
  }

  return { read, set, resolve, discover };
}
