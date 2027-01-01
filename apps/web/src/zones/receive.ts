import type { BookFilter, CompositionDocument, EventTimelineRead, View, ZoneImage } from '@rezics/composition';
import { eventCriteriaFor, isEventSearchPage, type EventSelection } from '@rezics/filter';
import {
  APPEARANCE,
  UI_LOCALES,
  VIEWS,
  isZoneHeaderMode,
  isZoneRoute,
  MAX_ZONE_PAGES,
  platformRegistry,
  planReads,
  validateComposition,
  walkStructuralContent,
} from '@rezics/composition';
import type { ZonePublic } from './appearance.ts';
import { readListSelection, validZoneCursor } from './visit.ts';

type PageTemplate = { scope: 'route' | 'type' | 'base' | 'generic'; key: string | null };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const revisionPattern = /^[1-9][0-9]*$/;
const visibility = new Set(['private', 'unlisted', 'public']);
const maxNameLength = 80;
/** Zone resource fields that never appear on the public page envelope. */
const privateEnvelopeKeys = new Set([
  'ownerId',
  'deletedAt',
  'restoreUntil',
  'configuration',
  'mounts',
  'scope',
  'scopes',
  'sources',
  'collections',
]);

/** Mount/owner identity in a read body. Subject `collections` and sourced `sources` reads stay. */
const leakedResourceKeys = new Set([
  'ownerId',
  'deletedAt',
  'restoreUntil',
  'configuration',
  'mounts',
  'scope',
  'scopes',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nativeId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function appearanceTokens(value: unknown): ZonePublic['appearance'] | undefined {
  if (!isRecord(value)) return;
  const appearance: ZonePublic['appearance'] = {};
  for (const name of Object.keys(APPEARANCE) as (keyof typeof APPEARANCE)[]) {
    const token = value[name];
    if (token === undefined) continue;
    if (typeof token !== 'string' || !(APPEARANCE[name] as readonly string[]).includes(token)) return;
    Object.assign(appearance, { [name]: token });
  }
  if (Object.keys(value).some((key) => !(key in APPEARANCE))) return;
  return appearance;
}

function publicLabels(value: unknown): ZonePublic['labels'] | undefined {
  if (!isRecord(value) || Object.keys(value).some((key) => !(UI_LOCALES as readonly string[]).includes(key))) return;
  const labels: Record<string, string> = {};
  for (const [locale, text] of Object.entries(value)) {
    if (typeof text !== 'string' || text.length > maxNameLength * 2 || !text.trim() || [...text].length > maxNameLength)
      return;
    labels[locale] = text;
  }
  return labels as ZonePublic['labels'];
}

function receiveZoneImage(value: unknown): ZoneImage | undefined {
  if (!isRecord(value) || !nativeId(value.id)) return;
  const { id, format, width, height } = value;
  if (
    (format !== 'webp' && format !== 'avif') ||
    typeof width !== 'number' ||
    !Number.isSafeInteger(width) ||
    width < 1 ||
    width > 2560 ||
    typeof height !== 'number' ||
    !Number.isSafeInteger(height) ||
    height < 1 ||
    height > 8192
  )
    return;
  return { id: id as string, format, width, height };
}

function navigation(value: unknown): ZonePublic['navigation'] | undefined {
  if (!Array.isArray(value) || value.length > MAX_ZONE_PAGES) return;
  const routes: ZonePublic['navigation'] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || Object.keys(item).join() !== 'route' || !isZoneRoute(item.route) || seen.has(item.route))
      return;
    seen.add(item.route);
    routes.push({ route: item.route });
  }
  return routes;
}

/** Public shell only: no owner, mounts, scopes, or source names. */
export function receiveZonePublic(value: unknown): ZonePublic | undefined {
  if (!isRecord(value) || Object.keys(value).some((key) => privateEnvelopeKeys.has(key))) return;
  const labels = publicLabels(value.labels);
  const appearance = appearanceTokens(value.appearance);
  const items = navigation(value.navigation);
  const primaryLanguage =
    value.primaryLanguage === null ? null : UI_LOCALES.find((key) => key === value.primaryLanguage);
  const headerMode = value.headerMode;
  const avatar = receiveZoneImage(value.avatar);
  const headerArtwork = receiveZoneImage(value.headerArtwork);
  if (
    !nativeId(value.id) ||
    typeof value.revision !== 'string' ||
    !revisionPattern.test(value.revision) ||
    !labels ||
    typeof value.visibility !== 'string' ||
    !visibility.has(value.visibility) ||
    !appearance ||
    !items ||
    primaryLanguage === undefined ||
    (value.sidebar !== undefined && typeof value.sidebar !== 'boolean') ||
    (headerMode !== undefined && !isZoneHeaderMode(headerMode))
  )
    return;
  return {
    id: value.id,
    revision: value.revision,
    labels,
    primaryLanguage,
    visibility: value.visibility as ZonePublic['visibility'],
    appearance,
    ...(headerMode ? { headerMode } : {}),
    ...(value.sidebar ? { sidebar: true } : {}),
    ...(avatar ? { avatar } : {}),
    ...(headerArtwork ? { headerArtwork } : {}),
    navigation: items,
  };
}

function template(value: unknown): PageTemplate | undefined {
  if (
    !isRecord(value) ||
    (value.scope !== 'route' && value.scope !== 'type' && value.scope !== 'base' && value.scope !== 'generic')
  )
    return;
  if (value.key !== null && typeof value.key !== 'string') return;
  return { scope: value.scope, key: value.key };
}

function documentOf(value: unknown): CompositionDocument | undefined {
  if (!isRecord(value) || !isRecord(value.root) || !isRecord(value.root.props) || !Array.isArray(value.content)) return;
  return value as unknown as CompositionDocument;
}

export type ReceivedRead = { status: number; body: unknown; retryAt?: number };

export function receiveEventWindow(body: unknown, read: EventTimelineRead, selection: EventSelection, cursor?: string) {
  try {
    if (
      isEventSearchPage(body, eventCriteriaFor(read.scope, selection), read.limit, cursor) &&
      body.state === 'ready' &&
      (body.next === null || validZoneCursor(body.next))
    )
      return body;
  } catch {
    // A replaced or incomplete policy must never reveal a broader window.
  }
}

/** Reject a mismatched window before either a reader or editor preview crosses the server boundary. */
export function acceptsEventWindows(page: ReceivedZonePage, selection?: EventSelection, cursor?: string) {
  const keys = Object.keys(page.reads).filter((key) => {
    const body = page.reads[key]!.body;
    return isRecord(body) && body.representation === 'events-v1';
  });
  const timeline = [...walkStructuralContent(platformRegistry, page.document.content)].find(
    (node) => node.type === 'EventTimeline',
  );
  if (!timeline) return !selection && !keys.length;
  if (
    page.template.scope !== 'route' ||
    keys.length !== 1 ||
    validateComposition(platformRegistry, page.document).length
  )
    return false;
  const plan = planReads(platformRegistry, page.document, { subject: null });
  const key = plan.nodes[timeline.props.id];
  if (!key || key !== keys[0]) return false;
  const descriptor = plan.reads[key];
  const read = page.reads[key];
  return (
    descriptor?.kind === 'eventTimeline' &&
    read?.status === 200 &&
    !!receiveEventWindow(read.body, descriptor, selection ?? {}, cursor)
  );
}

function receiveRead(value: unknown): ReceivedRead | undefined {
  if (!isRecord(value) || typeof value.status !== 'number' || !Number.isInteger(value.status)) return;
  if (value.status < 100 || value.status > 599) return;
  const body = Object.hasOwn(value, 'body') ? value.body : undefined;
  if (isRecord(body) && Object.keys(body).some((key) => leakedResourceKeys.has(key))) return;
  return {
    status: value.status,
    body,
    ...(typeof value.retryAt === 'number' ? { retryAt: value.retryAt } : {}),
  };
}

export type BookClassification = BookFilter & { label: string };

/** A shortcut has no client-derived count, cover or broader predicate. */
function classifications(value: unknown): BookClassification[] | undefined {
  if (!Array.isArray(value)) return;
  const terms: BookClassification[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (!isRecord(row) || typeof row.label !== 'string' || !row.label.trim()) return;
    const { label, ...filter } = row;
    const term = readListSelection({ filters: [filter] })?.filters?.[0];
    if (!term) return;
    const { node, property, scheme, concept } = term;
    const identity = JSON.stringify([node, property, scheme, concept]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    terms.push({ node, property, scheme, concept, label });
  }
  return terms;
}

export type ReceivedZonePage = {
  /** Set by the session-bound BFF only for viewer-specific Members. Never taken from a Zone document. */
  personalReader?: string;
  profile: string;
  template: PageTemplate;
  alias?: string;
  document: CompositionDocument;
  reads: Record<string, ReceivedRead>;
  zone: ZonePublic;
  subject?: string;
  views?: View[];
  classifications?: BookClassification[];
  genreLabel?: string;
};

const views = new Set<View>(VIEWS);

/** Typed receiving of a native Zone page: public shell, admitted reads, no private mount metadata. */
export function receiveZonePage(value: unknown): ReceivedZonePage | undefined {
  if (!isRecord(value) || Object.keys(value).some((key) => privateEnvelopeKeys.has(key))) return;
  const zone = receiveZonePublic(value.zone);
  const pageTemplate = template(value.template);
  const document = documentOf(value.document);
  const terms = classifications(value.classifications);
  if (
    !zone ||
    !pageTemplate ||
    (value.alias !== undefined &&
      (!isZoneRoute(value.alias) ||
        !value.alias ||
        pageTemplate.scope !== 'route' ||
        !zone.navigation.some(({ route }) => route === pageTemplate.key) ||
        zone.navigation.some(({ route }) => route === value.alias))) ||
    (value.classifications !== undefined && !terms) ||
    !document ||
    typeof value.profile !== 'string' ||
    value.profile.length === 0 ||
    !isRecord(value.reads)
  )
    return;
  const reads: Record<string, ReceivedRead> = {};
  for (const [key, result] of Object.entries(value.reads)) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(key)) return;
    const read = receiveRead(result);
    if (!read) return;
    reads[key] = read;
  }
  if (value.subject !== undefined && !nativeId(value.subject)) return;
  let pageViews: View[] | undefined;
  if (value.views !== undefined) {
    if (!Array.isArray(value.views) || value.views.some((view) => typeof view !== 'string' || !views.has(view as View)))
      return;
    pageViews = [...new Set(value.views as View[])];
  }
  return {
    profile: value.profile,
    template: pageTemplate,
    ...(typeof value.alias === 'string' ? { alias: value.alias } : {}),
    document,
    reads,
    zone,
    ...(typeof value.subject === 'string' ? { subject: value.subject } : {}),
    ...(terms ? { classifications: terms } : {}),
    ...(pageViews ? { views: pageViews } : {}),
  };
}

export type SlotContinuation = { next: string | null };

/** Overlapping/alias members keep the first native occurrence; continuation stays opaque, including empty windows. */
export function receiveSlotContinuation(body: unknown, cursor?: string): SlotContinuation | undefined {
  if (!isRecord(body) || body.next === cursor || (body.next !== null && !validZoneCursor(body.next))) return;
  const rows = Array.isArray(body.subjects) ? body.subjects : Array.isArray(body.members) ? body.members : undefined;
  if (!rows) return { next: body.next };
  for (const row of rows) {
    if (!isRecord(row)) return;
    const id = typeof row.id === 'string' ? row.id : typeof row.subjectId === 'string' ? row.subjectId : undefined;
    if (!id || !uuid.test(id)) return;
  }
  return { next: body.next };
}

function leaksPrivateFacts(body: unknown): boolean {
  return isRecord(body) && Object.keys(body).some((name) => leakedResourceKeys.has(name));
}

/** Anonymous SSR keeps the public shell. Only a live session can retain admitted private-mount rows. */
export function isolatePublicZonePage(page: ReceivedZonePage, session: boolean): ReceivedZonePage {
  if (session) {
    const reads: Record<string, ReceivedRead> = {};
    for (const [key, read] of Object.entries(page.reads)) {
      if (read.status === 200 && leaksPrivateFacts(read.body)) return isolatePublicZonePage(page, false);
      reads[key] = read;
    }
    return { ...page, reads };
  }
  const reads: Record<string, ReceivedRead> = {};
  for (const [key, read] of Object.entries(page.reads)) {
    if (read.status === 200 && leaksPrivateFacts(read.body)) continue;
    if (read.status === 401 || read.status === 403) continue;
    reads[key] = read;
  }
  return { ...page, reads };
}

/** Withheld native summaries stay null; the row is not filled from another source. */
export function withheldSlotRow(row: unknown): boolean {
  if (!isRecord(row)) return true;
  return Object.hasOwn(row, 'summary') && row.summary === null;
}
