import { isView, UI_LOCALES, type BookSelection, type View } from '@rezics/composition';

const origin = 'https://rezics.invalid';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const configuredRoute = /^(?!subjects(?:\/|$))[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/;
const maxCursorLength = 4864;
const cursorPattern = /^[A-Za-z0-9_-]{1,4864}$/;
const returnAddressCap = 32768;

export type ZoneVisitTarget = { kind: 'route'; route: string } | { kind: 'subject'; subject: string; view?: View };

export type ZoneVisit = {
  locale: string;
  zoneId: string;
  target: ZoneVisitTarget;
  cursor?: string;
  selection?: BookSelection;
  focus?: string;
};

// Router search values stay strings so locale switches and direct reloads round-trip.
export type ZonePageSearch = { cursor?: string; selection?: string; focus?: string };

const nodeId = /^[A-Za-z0-9_-]{1,64}$/;
function validFocus(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const [node, subject, ...extra] = value.split('.');
  return !!node && nodeId.test(node) && (subject === undefined || uuid.test(subject)) && !extra.length;
}

export function validBookSelection(value: unknown): value is BookSelection {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).some((key) => key !== 'tabs' && key !== 'filters')) return false;
  const { tabs, filters } = value as Record<string, unknown>;
  if (tabs !== undefined) {
    if (!tabs || typeof tabs !== 'object' || Array.isArray(tabs)) return false;
    const entries = Object.entries(tabs);
    if (
      !entries.length ||
      entries.length > 16 ||
      entries.some(([node, tab]) => !nodeId.test(node) || typeof tab !== 'string' || !nodeId.test(tab))
    )
      return false;
  }
  if (filters !== undefined) {
    if (!Array.isArray(filters) || !filters.length || filters.length > 16) return false;
    const dimensions = new Set<string>();
    for (const filter of filters) {
      if (!filter || typeof filter !== 'object' || Object.keys(filter).length !== 4) return false;
      const { node, property, concept, scheme } = filter;
      if (
        typeof node !== 'string' ||
        !nodeId.test(node) ||
        (property !== 'schema:keywords' && property !== 'schema:genre') ||
        typeof scheme !== 'string' ||
        !uuid.test(scheme) ||
        typeof concept !== 'string' ||
        !uuid.test(concept)
      )
        return false;
      const dimension = node + ':' + property;
      if (dimensions.has(dimension)) return false;
      dimensions.add(dimension);
    }
  }
  return tabs !== undefined || filters !== undefined;
}

function parseSelection(value: unknown): BookSelection | undefined {
  if (typeof value !== 'string' || value.length > 8192) return;
  try {
    const parsed: unknown = JSON.parse(value);
    if (validBookSelection(parsed)) return parsed;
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

export function zoneVisitSearch(search: ZonePageSearch) {
  return {
    ...zoneReadSearch(search),
    ...(search.focus ? { focus: search.focus } : {}),
  };
}

/** Map a served Zone page target onto the existing visit record. Cursor is continuation, not identity. */
export function zoneVisitFromRequest(
  locale: string,
  zoneId: string,
  target: { route: string } | { subject: string; view?: View },
  cursor?: string,
  selection?: BookSelection,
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
  if (value === undefined || value === '') return '';
  if (value.length > 255 || !configuredRoute.test(value)) return;
  return value;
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
    ...(validFocus(search.focus) ? { focus: search.focus } : {}),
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
  selection?: BookSelection,
  focus?: string,
): string {
  const suffix = route ? `/${route.split('/').map(encodeSegment).join('/')}` : '';
  const href = `${zoneHomeHref(locale, zoneId)}${suffix}`;
  const params = new URLSearchParams();
  if (selection) params.set('selection', JSON.stringify(selection));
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

/** A backlink is a locator, not evidence of list membership or authority to read the route. */
export function disclosedZoneListReturn(
  search: string,
  locale: string,
  zoneId: string,
  navigation: readonly { route: string }[],
): { href: string; route: string } | undefined {
  if (!search || search.length > returnAddressCap) return;
  const origins = new URLSearchParams(search).getAll('via');
  if (origins.length !== 1) return;
  const visit = parseZoneVisit(origins[0]!, locale);
  if (visit?.target.kind !== 'route' || visit.zoneId !== zoneId) return;
  const route = visit.target.route;
  return navigation.some((entry) => entry.route === route) ? { href: zoneVisitHref(visit), route } : undefined;
}

/** A later Zone revision or different target cannot reuse another visit's continuation. */
export function zoneVisitIdentity(visit: ZoneVisit, revision?: string): string {
  return JSON.stringify([visit.locale, visit.zoneId, visit.target, visit.selection ?? null, revision ?? null]);
}

export function retainZoneCursor(visit: ZoneVisit, identity: string, revision?: string): string | undefined {
  return zoneVisitIdentity(visit, revision) === identity ? visit.cursor : undefined;
}

export type BookFilter = NonNullable<BookSelection['filters']>[number];

function refinedVisit(visit: ZoneVisit, focus: string, tabs: BookSelection['tabs'], filters: readonly BookFilter[]) {
  const selection: BookSelection = {
    ...(tabs ? { tabs } : {}),
    ...(filters.length ? { filters: [...filters] } : {}),
  };
  return zoneVisitHref({
    locale: visit.locale,
    zoneId: visit.zoneId,
    target: visit.target,
    ...(tabs || filters.length ? { selection } : {}),
    focus,
  });
}

/** A replacement discards the departing list's filters, retaining independent groups. */
export function bookTabHref(visit: ZoneVisit, group: string, active: string, next: string) {
  if (active === next) return zoneVisitHref(visit);
  const tabs = { ...visit.selection?.tabs, [group]: next };
  const filters = (visit.selection?.filters ?? []).filter(({ node }) => node !== active);
  return refinedVisit(visit, group, tabs, filters);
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
export function bookFilterHref(visit: ZoneVisit, node: string, term?: BookFilter) {
  const current = visit.selection?.filters ?? [];
  const filters = current.filter((filter) => filter.node !== node || (term && filter.property !== term.property));
  if (term && !current.some((filter) => matchesBookFilter(filter, term))) {
    const { property, scheme, concept } = term;
    filters.push({ node, property, scheme, concept });
  }
  return refinedVisit(visit, node, visit.selection?.tabs, filters);
}
