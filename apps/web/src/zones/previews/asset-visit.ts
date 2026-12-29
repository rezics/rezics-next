import { ASSET_QUERY_LIMIT, ASSET_SELECTION_LIMIT, type AssetSelection } from '@rezics/composition';
import { notFound } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { previewAddress } from './address';
import { assetDiscovery } from './assets-data';

export type AssetSample = ReturnType<typeof assetDiscovery>;
const order = ['picks', 'new', 'updated', 'name'];
const homeKeys = ['feature', 'tab', 'shelf', 'lane'] as const;

function match(data: AssetSample, path: string) {
  const [area, id, rest] = path.split('/');
  if (rest !== undefined) throw notFound();
  const item = area === 'items' && id ? data.byId.get(id) : undefined;
  const group = area === 'sets' ? data.sets.find((set) => set.id === id) : undefined;
  const task = area === 'tasks' ? data.tasks.find((task) => task.id === id) : undefined;
  const creator = area === 'creators' && id ? data.creators.find((row) => row.id === id) : undefined;
  if (!item && !group && !task && !creator && !['', 'catalogue', 'my-assets', 'creators', 'sets'].includes(path))
    throw notFound();
  return { item, group, task, creator, saved: path === 'my-assets' };
}

function pick(values: readonly string[], key: string, query: URLSearchParams) {
  return [...new Set(query.getAll(key).filter((value) => values.includes(value)))].slice(0, ASSET_SELECTION_LIMIT);
}

function selectionFor(data: AssetSample, query: URLSearchParams, creatorId?: string): AssetSelection {
  const selection: AssetSelection = { node: 'assets' };
  const formats = pick(data.formats, 'format', query);
  const licenses = pick(
    data.licenses.map((x) => x.label),
    'license',
    query,
  );
  const channel = data.channels.find((x) => x.id === query.get('channel'));
  const tool = data.channels.find((x) => x.id === query.get('compatible'));
  const category = data.categories.find((x) => x.id === query.get('category'));
  const author = creatorId ?? data.creators.find((x) => x.id === query.get('author'))?.id;
  const q = query.get('q')?.trim().slice(0, ASSET_QUERY_LIMIT);
  if (q) selection.query = q;
  if (formats.length) selection.formats = formats;
  if (licenses.length) selection.licenses = licenses;
  if (channel) selection.channel = channel.id;
  if (category) selection.category = category.id;
  if (author) selection.author = author;
  if (tool) selection.compatibleWith = { id: tool.id };
  return selection;
}
function address(selection: AssetSelection, sort = 'picks', page = 1) {
  const q = new URLSearchParams();
  if (selection.query) q.set('q', selection.query);
  if (selection.channel) q.set('channel', selection.channel);
  if (selection.category) q.set('category', selection.category);
  if (selection.author) q.set('author', selection.author);
  if (selection.compatibleWith) q.set('compatible', selection.compatibleWith.id);
  for (const value of selection.formats ?? []) q.append('format', value);
  for (const value of selection.licenses ?? []) q.append('license', value);
  if (sort !== 'picks') q.set('sort', sort);
  if (page > 1) q.set('page', String(page));
  return q;
}
function homeState(data: AssetSample, query: URLSearchParams) {
  const next = new URLSearchParams();
  for (const key of homeKeys) {
    const value = query.get(key);
    if (
      value &&
      (key === 'shelf'
        ? /^[1-9][0-9]?$/.test(value)
        : key === 'feature'
          ? data.sets.some((set) => set.id === value)
          : key === 'tab'
            ? order.slice(0, 3).includes(value)
            : data.categories.some((row) => !row.parent && row.id === value))
    )
      next.set(key, value);
  }
  return next;
}
const number = (raw: string | null) => (raw && /^[1-9][0-9]{0,3}$/.test(raw) ? Number(raw) : 1);

// A source is a bounded local page state. Never redirect to an arbitrary URL from a query.
function source(
  data: AssetSample,
  locale: string,
  raw: string | null,
  depth = 0,
): { href: string; key: string; path: string; params: URLSearchParams } | undefined {
  if (!raw || raw.length > 3000 || depth > 1) return;
  const [, path, search, anchor] =
    /^([a-z0-9-]*(?:\/[a-z0-9-]+)?)(?:\?([^#]*))?(?:#(entry-[a-z0-9-]{1,140}))?$/.exec(raw) ?? [];
  if (path === undefined) return;
  try {
    const target = match(data, path);
    const params = new URLSearchParams(search);
    const sort = order.find((x) => x === params.get('sort'));
    const q = path ? address(selectionFor(data, params), sort, number(params.get('page'))) : homeState(data, params);
    const id = params.get('version');
    if (id && target.item?.versions.some((version) => version.id === id)) q.set('version', id);
    const parent = source(data, locale, params.get('via'), depth + 1);
    if (parent) q.set('via', parent.key);
    return {
      href: previewAddress(locale)('assets', path, q, anchor),
      path,
      params: q,
      key: locationKey(path, q, anchor),
    };
  } catch {
    return;
  }
}
function locationKey(path: string, query: URLSearchParams, anchor?: string) {
  return path + '?' + query.toString() + (anchor ? '#' + anchor : '');
}

export function assetVisit(locale: string, path: string, search: string) {
  const data = assetDiscovery(locale);
  const route = match(data, path);
  const params = new URLSearchParams(search);
  const zh = locale.startsWith('zh');
  const zoneHref = previewAddress(locale);
  const href = (target: string, query?: URLSearchParams, anchor?: string) => zoneHref('assets', target, query, anchor);
  const via = source(data, locale, params.get('via'));
  const home = homeState(data, params);
  const version = params.get('version');
  if (version && route.item && !route.item.versions.some((item) => item.id === version)) throw notFound();
  const selectedId = version ?? route.item?.versions[0]?.id ?? '';
  const sort = order.find((x) => x === params.get('sort')) ?? 'picks';
  const page = number(params.get('page'));
  const selection = selectionFor(data, params, route.creator?.id);
  const browse = !!route.creator || !!route.task || !!route.group || route.saved || path === 'catalogue';
  const context = (q: URLSearchParams) => {
    if (via) q.set('via', via.key);
    return q;
  };
  const current = !path
    ? home
    : context(browse ? address(selection, sort, page) : new URLSearchParams(route.item ? { version: selectedId } : {}));
  const key = (anchor?: string) => locationKey(path, current, anchor);
  const link = (to: string, anchor?: string, query = new URLSearchParams()) => {
    const next = new URLSearchParams(query);
    next.set('via', key(anchor));
    return href(to, next);
  };
  const list = (next: AssetSelection, rank = sort, n = 1) => {
    const q = address(next, rank, n);
    return browse ? href(path, context(q)) : link('catalogue', undefined, q);
  };
  const versionHref = (id: string) => href(path, context(new URLSearchParams({ version: id })));
  const creatorHref = (id: string, anchor?: string) => link('creators/' + id, anchor);
  const label =
    route.group?.title ??
    route.creator?.label ??
    route.task?.label ??
    route.item?.title ??
    (route.saved
      ? m.zone_my_assets()
      : path === 'creators'
        ? m.zone_asset_creators()
        : path === 'sets'
          ? zh
            ? '编辑专题'
            : 'Collections'
          : path
            ? m.zone_asset_all()
            : m.zone_assets());
  return {
    data,
    locale,
    path,
    zh,
    via,
    home,
    sort,
    page,
    selection,
    selectedId,
    browse,
    label,
    href,
    zoneHref,
    link,
    list,
    versionHref,
    creatorHref,
    ...route,
  };
}
export type AssetVisit = ReturnType<typeof assetVisit>;
