import {
  isView,
  isZoneRoute,
  UI_LOCALES,
  parseListSelection,
  bookRefinements,
  type AssetSelection,
  type PageFilter,
  type BookFilter,
  type ListSelection,
  type View,
} from '@rezics/composition';
import { bookCharacterFilter, parseFilter, readBookCharacterBands, type BookCharacterBand } from '@rezics/filter';
import type { ZonePublic } from './appearance';

const origin = 'https://rezics.invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const maxCursorLength = 4864;
const cursorPattern = /^[A-Za-z0-9_-]{1,4864}$/;
const returnAddressCap = 32768;

export type ZoneVisitTarget = { kind: 'route'; route: string } | { kind: 'subject'; subject: string; view?: View };

export type ZoneVisit = {
  locale: string;
  zoneId: string;
  target: ZoneVisitTarget;
  cursor?: string;
  selection?: ListSelection;
  focus?: string;
};

// Router search values stay strings so locale switches and direct reloads round-trip.
export type ZonePageSearch = { cursor?: string; selection?: string; focus?: string };

const nodeId = /^[A-Za-z0-9_-]{1,64}$/;

/** A Collection may appear under multiple themed entries, each with the same member IDs. */
export function bookCollectionRow(entry: string, collection: string, member: string): string | undefined {
  if (nodeId.test(entry) && uuid.test(collection) && uuid.test(member)) return [entry, collection, member].join('~');
}

function validBookRow(value: string): boolean {
  if (nodeId.test(value)) return true;
  const [entry, collection, member] = value.split('~', 3);
  return !!entry && !!collection && !!member && bookCollectionRow(entry, collection, member) === value;
}

export function validZoneFocus(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const [node, subject, row, ...extra] = value.split('.');
  return (
    !!node &&
    nodeId.test(node) &&
    (subject === undefined || uuid.test(subject)) &&
    (row === undefined || validBookRow(row)) &&
    !extra.length
  );
}

/** selectListPage appends the canonical choices after the list's mandatory restrictions. */
export function appliesBookFilters(
  filter: PageFilter,
  selected: BookFilter[],
  bands: readonly BookCharacterBand[] = [],
) {
  const size = selected.length + Number(!!bands.length);
  if (!size || !('and' in filter) || filter.and.length <= size) return false;
  if (bands.length) {
    const applied = readBookCharacterBands(filter.and.at(-1));
    if (applied?.length !== bands.length || !applied.every((band) => bands.includes(band))) return false;
  }
  return filter.and
    .slice(-size)
    .slice(0, selected.length)
    .every((clause, index) => {
      if (!('statement' in clause)) return false;
      const value = clause.statement;
      const { property, concept, scheme } = selected[index]!;
      return (
        value.property === property &&
        'in' in value &&
        value.in.length === 1 &&
        value.in[0] === concept &&
        value.concept?.scheme === scheme &&
        !value.concept.includeChildren &&
        !value.inverse &&
        !value.qualifiers?.length
      );
    });
}

export function readListSelection(value: unknown): ListSelection | undefined {
  try {
    return parseListSelection(value);
  } catch {
    return;
  }
}

function parseSelection(value: unknown): ListSelection | undefined {
  if (typeof value !== 'string' || value.length > 16384) return;
  try {
    const selected = readListSelection(JSON.parse(value));
    return value.length <= 8192 || selected?.events ? selected : undefined;
  } catch {
    return;
  }
}

export function zoneReadSearch(search: ZonePageSearch) {
  const selection = parseSelection(search.selection);
  return {
    ...(search.cursor ? { cursor: search.cursor } : {}),
    ...(selection ? { selection } : {}),
  };
}

export function zoneVisitSearch(search: ZonePageSearch, cursorRestarted = false) {
  const request = zoneReadSearch(search);
  if (cursorRestarted) delete request.cursor;
  return {
    ...request,
    ...(search.focus ? { focus: search.focus } : {}),
  };
}

/** Map a served Zone page target onto the existing visit record. Cursor is continuation, not identity. */
export function zoneVisitFromRequest(
  locale: string,
  zoneId: string,
  target: { route: string } | { subject: string; view?: View },
  cursor?: string,
  selection?: ListSelection,
): ZoneVisit {
  const visitTarget: ZoneVisitTarget =
    'route' in target
      ? { kind: 'route', route: target.route }
      : { kind: 'subject', subject: target.subject, ...(target.view ? { view: target.view } : {}) };
  return {
    locale,
    zoneId,
    target: visitTarget,
    ...(selection ? { selection } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

function encodeSegment(value: string): string {
  return encodeURIComponent(value);
}

export function zoneConfiguredRoute(value: string | undefined): string | undefined {
  if (value === undefined) return '';
  return isZoneRoute(value) ? value : undefined;
}

export function validZoneCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length <= maxCursorLength && cursorPattern.test(value);
}

/** Invalid or oversized cursors are dropped so the reader restarts under current authority. */
export function zonePageSearch(search: Record<string, unknown>): ZonePageSearch {
  const keys = Object.keys(search);
  if (keys.some((key) => key !== 'cursor' && key !== 'selection' && key !== 'focus')) return {};
  if (search.selection !== undefined && !parseSelection(search.selection)) return {};
  return {
    ...(validZoneCursor(search.cursor) ? { cursor: search.cursor } : {}),
    ...(typeof search.selection === 'string' ? { selection: search.selection } : {}),
    ...(validZoneFocus(search.focus) ? { focus: search.focus } : {}),
  };
}

export function zoneHomeHref(locale: string, zoneId: string): string {
  return `/${encodeSegment(locale)}/zones/${encodeSegment(zoneId)}`;
}

export function zoneRouteHref(
  locale: string,
  zoneId: string,
  route = '',
  cursor?: string,
  selection?: ListSelection,
  focus?: string,
): string {
  const suffix = route ? `/${route.split('/').map(encodeSegment).join('/')}` : '';
  const href = `${zoneHomeHref(locale, zoneId)}${suffix}`;
  const params = new URLSearchParams();
  if (selection) params.set('selection', JSON.stringify(parseListSelection(selection)));
  if (cursor) params.set('cursor', cursor);
  if (focus) params.set('focus', focus);
  return params.size ? `${href}?${params}` : href;
}

export function zoneSubjectHref(
  locale: string,
  zoneId: string,
  subjectId: string,
  view: View | undefined = undefined,
): string {
  const base = `${zoneHomeHref(locale, zoneId)}/subjects/${encodeSegment(subjectId)}`;
  return view && view !== 'overview' ? `${base}/${encodeSegment(view)}` : base;
}

export function zoneVisitHref(visit: ZoneVisit): string {
  if (visit.target.kind === 'subject')
    return zoneSubjectHref(visit.locale, visit.zoneId, visit.target.subject, visit.target.view);
  return zoneRouteHref(visit.locale, visit.zoneId, visit.target.route, visit.cursor, visit.selection, visit.focus);
}

export function zoneListHref(visit: ZoneVisit, cursor?: string): string {
  const route = visit.target.kind === 'route' ? visit.target.route : '';
  return zoneRouteHref(visit.locale, visit.zoneId, route, cursor, visit.selection);
}

/** Keep the native tab context. Changing the query or ordering always starts a new window. */
export function assetListHref(visit: ZoneVisit, asset?: AssetSelection) {
  const selection: ListSelection = { ...visit.selection };
  if (asset) selection.asset = asset;
  else delete selection.asset;
  return zoneVisitHref({
    locale: visit.locale,
    zoneId: visit.zoneId,
    target: visit.target,
    ...(Object.keys(selection).length ? { selection } : {}),
  });
}

/** Drop continuation without assigning `cursor: undefined` under exact optional properties. */
export function zoneVisitWithoutCursor(visit: ZoneVisit): ZoneVisit {
  const { cursor: _cursor, ...rest } = visit;
  return rest;
}

export function zoneLocationSearch(search: unknown): ZonePageSearch {
  if (search === null || typeof search !== 'object' || Array.isArray(search)) return {};
  return zonePageSearch(search as Record<string, unknown>);
}

export function zoneMemberHref(visit: ZoneVisit, subject: { id: string }): string {
  return zoneSubjectHref(visit.locale, visit.zoneId, subject.id);
}

export function zoneListMemberHref(
  { visit, page }: { visit: ZoneVisit; page: { zone: ZonePublic } },
  node: string,
  id: string,
  row?: string,
) {
  const href = zoneMemberHref(visit, { id });
  if (visit.target.kind !== 'route') return href;
  const route = visit.target.route;
  if (!page.zone.navigation.some((entry) => entry.route === route)) return href;
  const focus = [node, id, row].filter(Boolean).join('.');
  // History keeps the full row. A partial URL locator could select another occurrence of the same Subject.
  const via = zoneVisitHref({ ...visit, focus: validZoneFocus(focus) ? focus : node });
  return href + '?' + new URLSearchParams({ via });
}

function decodeSegment(value: string): string | undefined {
  try {
    const decoded = decodeURIComponent(value);
    if (
      decoded.includes('\\') ||
      decoded.includes('/') ||
      /[\u0000-\u001f\u007f]/u.test(decoded) ||
      decoded === '.' ||
      decoded === '..'
    )
      return;
    return decoded;
  } catch {
    return;
  }
}

/** Public locators only: locale, Zone, configured route or admitted subject, bounded selection, optional opaque cursor and focus locator. */
export function zoneVisitReturn(value: unknown, locale?: string): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > returnAddressCap ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u0020\u007f]/u.test(value)
  )
    return;
  try {
    const url = new URL(value, origin);
    // URL would otherwise normalize a dot segment before we can reject the supplied route.
    if (url.origin !== origin || url.hash || url.pathname !== value.split(/[?#]/, 1)[0]) return;
    const parts = url.pathname.split('/');
    if (parts.length < 4 || parts[0] !== '' || parts[2] !== 'zones') return;
    const language = decodeSegment(parts[1] ?? '');
    const zoneId = decodeSegment(parts[3] ?? '');
    if (
      !language ||
      !UI_LOCALES.includes(language as (typeof UI_LOCALES)[number]) ||
      (locale !== undefined && locale !== language) ||
      !zoneId ||
      !uuid.test(zoneId)
    )
      return;
    const keys = [...url.searchParams.keys()];
    const search = zonePageSearch(Object.fromEntries(url.searchParams));
    if (Object.keys(search).length !== keys.length) return;
    const { cursor, selection, focus } = zoneVisitSearch(search);
    if (parts.length === 4) return zoneRouteHref(language, zoneId, '', cursor, selection, focus);
    if (parts[4] === 'subjects') {
      if (keys.length || parts.length < 6 || parts.length > 7) return;
      const subjectId = decodeSegment(parts[5] ?? '');
      if (!subjectId || !uuid.test(subjectId)) return;
      if (parts.length === 6) return zoneSubjectHref(language, zoneId, subjectId);
      const view = decodeSegment(parts[6] ?? '');
      if (!view || !isView(view) || view === 'overview') return;
      return zoneSubjectHref(language, zoneId, subjectId, view);
    }
    const segments = parts.slice(4).map(decodeSegment);
    if (segments.some((segment) => !segment)) return;
    const route = segments.join('/');
    if (zoneConfiguredRoute(route) !== route) return;
    return zoneRouteHref(language, zoneId, route, cursor, selection, focus);
  } catch {
    return;
  }
}

export function parseZoneVisit(href: string, locale?: string): ZoneVisit | undefined {
  const accepted = zoneVisitReturn(href, locale);
  if (!accepted) return;
  const url = new URL(accepted, origin);
  const parts = url.pathname.split('/');
  const language = decodeURIComponent(parts[1]!);
  const zoneId = decodeURIComponent(parts[3]!);
  const search = zonePageSearch(Object.fromEntries(url.searchParams));
  if (parts[4] === 'subjects') {
    const subject = decodeURIComponent(parts[5]!);
    const view = parts[6] ? (decodeURIComponent(parts[6]) as View) : undefined;
    return {
      locale: language,
      zoneId,
      target: { kind: 'subject', subject, ...(view ? { view } : {}) },
    };
  }
  const route = parts
    .slice(4)
    .map((segment) => decodeURIComponent(segment))
    .join('/');
  return {
    locale: language,
    zoneId,
    target: { kind: 'route', route },
    ...zoneVisitSearch(search),
  };
}

/** Parse a single same-Zone locator. Only the route name is needed to check current navigation. */
function listOrigin(search: string, locale: string, zoneId: string) {
  if (!search || search.length > returnAddressCap) return;
  const origins = new URLSearchParams(search).getAll('via');
  if (origins.length !== 1) return;
  const visit = parseZoneVisit(origins[0]!, locale);
  if (visit?.target.kind !== 'route' || visit.zoneId !== zoneId) return;
  return { route: visit.target.route, visit };
}

/** A Library handoff can resume this exact Zone subject and a single local list locator. */
export function zoneSubjectVisitReturn(href: string, subjectId: string, locale: string): string | undefined {
  if (href.length > returnAddressCap || href.includes('#')) return;
  const separator = href.indexOf('?');
  const path = separator < 0 ? href : href.slice(0, separator);
  const visit = parseZoneVisit(path, locale);
  if (visit?.target.kind !== 'subject' || visit.target.subject !== subjectId) return;
  const destination = zoneVisitHref(visit);
  if (separator < 0) return destination;
  const search = href.slice(separator + 1);
  const list = listOrigin(search, locale, visit.zoneId);
  if (!list || new URLSearchParams(search).size !== 1) return;
  return destination + '?' + new URLSearchParams({ via: zoneVisitHref(list.visit) });
}

export function zoneListOriginRoute(search: string, locale: string, zoneId: string): string | undefined {
  return listOrigin(search, locale, zoneId)?.route;
}

/** A backlink is a locator, not evidence of list membership or authority to read the route. */
export function disclosedZoneListReturn(
  search: string,
  locale: string,
  zoneId: string,
  navigation: readonly { route: string }[],
): { href: string; route: string } | undefined {
  const origin = listOrigin(search, locale, zoneId);
  if (!origin || !navigation.some((entry) => entry.route === origin.route)) return;
  return { href: zoneVisitHref(origin.visit), route: origin.route };
}

/** A later Zone revision or different target cannot reuse another visit's continuation. */
export function zoneVisitIdentity(visit: ZoneVisit, revision?: string): string {
  return JSON.stringify([visit.locale, visit.zoneId, visit.target, visit.selection ?? null, revision ?? null]);
}

export function retainZoneCursor(visit: ZoneVisit, identity: string, revision?: string): string | undefined {
  return zoneVisitIdentity(visit, revision) === identity ? visit.cursor : undefined;
}

/** Moving to a confirmed list on another route carries only that list's refinements. */
export function listBookSelection(selection: ListSelection | undefined, node: string): ListSelection | undefined {
  const filters = selection?.filters?.filter((term) => term.node === node);
  const bands = selection?.characterBands;
  const selected = bands && Object.hasOwn(bands, node) ? bands[node] : undefined;
  if (!filters?.length && !selected) return;
  return {
    ...(filters?.length ? { filters } : {}),
    ...(selected ? { characterBands: { [node]: selected } } : {}),
  };
}

export function hasBookSelection(selection?: ListSelection) {
  return !!selection?.filters?.length || !!selection?.characterBands;
}

function refinedVisit(
  visit: ZoneVisit,
  focus: string,
  tabs: ListSelection['tabs'],
  filters: readonly BookFilter[],
  departing?: string,
  characterBands = { ...visit.selection?.characterBands },
) {
  if (departing) delete characterBands[departing];
  const selection: ListSelection = {
    ...(tabs ? { tabs } : {}),
    ...(Object.keys(characterBands).length ? { characterBands } : {}),
    ...(filters.length ? { filters: [...filters] } : {}),
    ...(visit.selection?.asset && visit.selection.asset.node !== departing ? { asset: visit.selection.asset } : {}),
  };
  return zoneVisitHref({
    locale: visit.locale,
    zoneId: visit.zoneId,
    target: visit.target,
    ...(Object.keys(selection).length ? { selection } : {}),
    focus,
  });
}

/** A replacement discards the departing list's filters, retaining independent groups. */
export function listTabHref(visit: ZoneVisit, group: string, active: string, next: string) {
  if (active === next) return zoneVisitHref(visit);
  const tabs = { ...visit.selection?.tabs, [group]: next };
  const filters = (visit.selection?.filters ?? []).filter(({ node }) => node !== active);
  return refinedVisit(visit, group, tabs, filters, active);
}

export function matchesBookFilter(left: BookFilter, right: BookFilter) {
  return (
    left.node === right.node &&
    left.property === right.property &&
    left.scheme === right.scheme &&
    left.concept === right.concept
  );
}

/** Toggle an exact term or clear one list. Never copy labels or other response data into a URL. */
export function bookFilterHref(visit: ZoneVisit, node: string, term?: BookFilter, focus = node) {
  const current = visit.selection?.filters ?? [];
  const filters = current.filter((filter) => (term ? !matchesBookFilter(filter, term) : filter.node !== node));
  if (term && !current.some((filter) => matchesBookFilter(filter, term))) {
    const { property, scheme, concept } = term;
    filters.push({ node, property, scheme, concept });
  }
  return refinedVisit(visit, focus, visit.selection?.tabs, filters, term ? undefined : node);
}

export function canAddBookFilter(filter: PageFilter, term: BookFilter) {
  try {
    const clauses = 'and' in filter ? filter.and : [filter];
    parseFilter({ and: [...clauses, ...bookRefinements([term])] });
    return true;
  } catch {
    return false;
  }
}

/** Replace just the reader's final band group. A curator's range remains part of the fixed prefix. */
export function bookCharacterHref(visit: ZoneVisit, node: string, filter: PageFilter, next: BookCharacterBand[]) {
  const characterBands = { ...visit.selection?.characterBands };
  const clauses = 'and' in filter ? [...filter.and] : [filter];
  if (Object.hasOwn(characterBands, node)) {
    if (!appliesBookFilters(filter, [], characterBands[node])) return;
    clauses.pop();
    delete characterBands[node];
  }

  try {
    const group = bookCharacterFilter(next);
    if (group) parseFilter({ and: [...clauses, group] });
    return refinedVisit(
      visit,
      node,
      visit.selection?.tabs,
      visit.selection?.filters ?? [],
      undefined,
      next.length ? { ...characterBands, [node]: next } : characterBands,
    );
  } catch {
    return;
  }
}

/** The Zone shell admits the list against its current navigation. Only its own Subject views can carry it. */
export function withZoneListReturn(href: string, locale: string, listHref: string | undefined): string {
  if (!listHref) return href;
  const destination = parseZoneVisit(href, locale);
  if (destination?.target.kind !== 'subject' || zoneVisitHref(destination) !== href) return href;
  const list = parseZoneVisit(listHref, locale);
  if (list?.target.kind !== 'route' || list.zoneId !== destination.zoneId || zoneVisitHref(list) !== listHref)
    return href;
  return href + '?' + new URLSearchParams({ via: listHref });
}
