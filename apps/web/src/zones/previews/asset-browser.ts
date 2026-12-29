import { assetResults, type AssetDiscovery, type AssetEvidence, type AssetMatch } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import type { AssetScope, AssetTile } from '../assets/model';
import type { AssetSort } from '../assets/results';
import { assetVisit, type AssetSample, type AssetVisit } from './asset-visit';
import type { AssetWork } from './assets-data';

const pageSize = 24;
function index(data: AssetSample) {
  const config: AssetDiscovery = {
    kind: 'asset',
    categories: data.categories.map(({ label, ...row }) => ({ ...row, title: label, subtypes: [row.id] })),
  };
  const tools = new Map(data.channels.map(({ id, label }) => [id, { id, label }]));
  const licenses = new Map(data.licenses.map(({ id, label }) => [id, label]));
  const evidence = new Map<string, AssetEvidence>();
  for (const work of data.assets) {
    evidence.set(work.id, {
      id: work.id,
      title: work.title,
      description: work.summary,
      kind: work.assetKind,
      subtypes: [work.categoryId],
      authors: [{ id: work.creatorId, label: work.creator }],
      versions: work.versions.map(({ id, label, format, license, channels }) => ({
        version: { id, label, versionLabel: label },
        formats: [{ format }],
        licenses: [licenses.get(license)!],
        targets: channels.map((tool) => tools.get(tool)!),
      })),
    });
  }
  const recent = (field: 'published' | 'updated') => [...data.assets].sort((a, b) => b[field].localeCompare(a[field]));
  return { evidence, config, licenses, latest: recent('published'), updated: recent('updated') };
}
const sources = new WeakMap<AssetSample, ReturnType<typeof index>>();
function getIndex(data: AssetSample) {
  if (!sources.has(data)) sources.set(data, index(data));
  return sources.get(data)!;
}

function matchWindow(visit: AssetVisit, saved: ReadonlySet<string>) {
  const { data, locale, task, selection, group } = visit;
  const { config, evidence } = getIndex(data);
  const population = group?.assets ?? (task ? data.assets.filter((work) => work.modes.includes(task.id)) : data.assets);
  const roots = new Map<string, AssetWork>();
  const input: AssetEvidence[] = [];
  for (const work of population) {
    const row = evidence.get(work.id)!;
    if (visit.saved) {
      for (const version of row.versions) {
        if (!saved.has(version.version.id)) continue;
        const id = version.version.id;
        roots.set(id, work);
        input.push({ ...row, id, versions: [version] });
      }
    } else {
      roots.set(work.id, work);
      input.push(row);
    }
  }
  const { matches, facets } = assetResults(config, input, selection, locale, true);
  const authors = new Map<string, number>();
  for (const id of matches.keys()) {
    const work = roots.get(id)!;
    authors.set(work.creatorId, (authors.get(work.creatorId) ?? 0) + 1);
  }
  if (!selection.author) {
    facets.authors = data.creators
      .filter((row) => authors.has(row.id))
      .map(({ id, label }) => ({ id, label, count: authors.get(id)! }));
    if (facets.truncated?.every((key) => key === 'authors')) delete facets.truncated;
  }
  return { matches, facets, roots, authors };
}

// The unfiltered public population is immutable. Paging, changing the featured set and opening
// its artwork reuse that projection. Never retain a reader's query or personal selections.
const defaults = new WeakMap<AssetSample, ReturnType<typeof matchWindow>>();
function matchesFor(visit: AssetVisit, saved: ReadonlySet<string>) {
  const { data, task, selection, group } = visit;
  if (visit.saved || task || group || Object.keys(selection).length !== 1) return matchWindow(visit, saved);
  if (!defaults.has(data)) defaults.set(data, matchWindow(visit, saved));
  return defaults.get(data)!;
}

export function assetWindow(visit: AssetVisit, saved: ReadonlySet<string>) {
  const previous =
    visit.item && visit.via ? assetVisit(visit.locale, visit.via.path, visit.via.params.toString()) : undefined;
  const listing = previous?.browse ? previous : visit;
  const { data, locale, creator, task, selection, group, sort, page, zh, path } = listing;
  const { licenses, latest, updated } = getIndex(data);
  const { matches, facets, roots, authors } = matchesFor(listing, saved);
  const channels = data.channels.map(({ id, label }) => ({
    id,
    label,
    count: facets.channels.find((x) => x.id === id)?.count ?? 0,
  }));
  const scoped = !!task || !!creator || !!group || listing.saved;
  const scope: AssetScope = {
    home: visit.href(''),
    name: m.zone_assets(),
    all: path ? visit.href('catalogue') : visit.link('catalogue'),
    locale,
    selection,
    facets,
    categories: data.categories,
    channels,
    creator,
    href: listing.list,
    initial: !path,
    scoped: scoped || (!!path && !listing.browse),
    heading: scoped ? listing.label : undefined,
  };
  function tile(work: AssetWork, shelf: string, match?: AssetMatch): AssetTile {
    const version = work.versions.find((v) => v.id === match?.version?.id) ?? work.versions[0]!;
    const id = visit.saved ? version.id : work.id;
    const focus = 'entry-' + shelf + '-' + id;
    return {
      id,
      title: work.title,
      summary: work.summary,
      format: match?.format ?? version.format,
      license: match?.license ?? licenses.get(version.license),
      focus,
      creator: { label: work.creator, ...(visit.creator ? {} : { href: visit.creatorHref(work.creatorId, focus) }) },
      href: visit.link('items/' + work.id, focus, new URLSearchParams({ version: version.id })),
      art: work.art,
      saved: saved.has(version.id),
    };
  }
  const ids = [...matches.keys()];
  if (sort === 'name') {
    const names = new Intl.Collator(locale, { numeric: true });
    ids.sort((a, b) => names.compare(roots.get(a)!.title, roots.get(b)!.title));
  } else if (sort === 'new' || sort === 'updated') {
    const field = sort === 'new' ? 'published' : 'updated';
    ids.sort((a, b) => roots.get(b)![field].localeCompare(roots.get(a)![field]));
  }
  const pages = Math.max(1, Math.ceil(ids.length / pageSize));
  const current = Math.min(page, pages);
  const tiles = visit.browse
    ? ids.slice((current - 1) * pageSize, current * pageSize).map((id) => tile(roots.get(id)!, 'list', matches.get(id)))
    : [];
  const rank: AssetSort = {
    active: sort,
    items: [
      { value: 'picks', label: zh ? '默认排序' : 'Default order' },
      { value: 'new', label: zh ? '最新发布' : 'New releases' },
      { value: 'updated', label: m.zone_asset_recent() },
      { value: 'name', label: m.zone_asset_order_name() },
    ].map((item) => ({ ...item, href: visit.list(selection, item.value) })),
  };
  const paging = {
    page: current,
    pages,
    previous: current > 1 ? visit.list(selection, sort, current - 1) : undefined,
    next: current < pages ? visit.list(selection, sort, current + 1) : undefined,
  };
  return { scope, tile, tiles, rank, paging, authors, latest, updated, listing };
}
export type AssetWindow = ReturnType<typeof assetWindow>;
