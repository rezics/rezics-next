import { shelfColumnIds, shelfLayouts, type ShelfLayout } from '../settings-contract';

export { shelfColumnIds, shelfLayouts, type PersonalShelfColumnId, type ShelfLayout } from '../settings-contract';

export type LibraryEntryStateWrite = string;

// The native shelf's public-Type grammar. Bound URL input before testing the opaque value.
export function libraryShelfType(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 2048 && /^[a-z][a-z0-9_]*:[\x21-\x7e]+$(?![\s\S])/.test(value)
    ? value
    : undefined;
}

const entryStateId = /^[a-z][a-z0-9_.-]{0,63}$(?![\s\S])/;

export function libraryEntryStateWrite(value: string | undefined): LibraryEntryStateWrite | undefined {
  return value !== undefined && entryStateId.test(value) ? value : undefined;
}

export const shelfSizes = ['s', 'm', 'l'] as const;
export type ShelfSize = (typeof shelfSizes)[number];

/** A bounded display value. Omission and an explicit complete set remain distinct URL choices. */
export function shelfColumns(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.length || value.length > 128) return undefined;
  const fields = value.split(',');
  if (fields.some((field) => !(shelfColumnIds as readonly string[]).includes(field))) return undefined;
  const chosen = shelfColumnIds.filter((field) => field === 'title' || fields.includes(field));
  return chosen.join(',');
}

export type ShelfDisplay = {
  layout: ShelfLayout;
  size: ShelfSize;
  columns?: string;
  layoutExplicit?: boolean;
  layoutSource?: 'url' | 'type' | 'all' | 'application';
  sizeExplicit?: boolean;
  columnsExplicit?: boolean;
};

export const shelfOrders = ['lastActivity', 'createdAt', 'finishedAt'] as const;
export const shelfDirections = ['desc', 'asc'] as const;
// Address recognition is independent of native availability. A retained score address must never become a date visit.
const shelfAddressOrders = [...shelfOrders, 'personalScore', 'priority', 'title'] as const;
export type ShelfSort = { orderBy: (typeof shelfAddressOrders)[number]; direction: (typeof shelfDirections)[number] };

/** Only the historic states with an adopted date default differ; every other exact profile state uses activity. */
export function shelfSort(search: Pick<ShelfSearch, 'state' | 'orderBy' | 'direction'>): ShelfSort {
  return {
    orderBy:
      search.orderBy ??
      (search.state === 'planned' ? 'createdAt' : search.state === 'completed' ? 'finishedAt' : 'lastActivity'),
    direction: search.direction ?? (search.orderBy === 'priority' ? 'asc' : 'desc'),
  };
}

const defaultLayout: ShelfLayout = 'grid';
const defaultSize: ShelfSize = 'm';
const routeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$(?![\s\S])/i;
export const SHELF_CURSOR_MAX_LENGTH = 2048;

export const shelfTitleLimit = 128;

export type ShelfTitleFilter = {
  titleContains?: string;
  titlePrefix?: string;
};

export function shelfTitleFilter({ titleContains, titlePrefix }: ShelfTitleFilter): ShelfTitleFilter {
  return {
    ...(titleContains ? { titleContains } : {}),
    ...(titlePrefix ? { titlePrefix } : {}),
  };
}

function validShelfTitleTerm(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length <= shelfTitleLimit && !!raw.trim() && !/[\p{Cc}\p{Cs}]/u.test(raw);
}

const countedStates = ['planned', 'in_progress', 'completed', 'paused', 'dropped'];

export function numberedShelf(order: ShelfSort['orderBy'], state?: string) {
  return shelfOrders.some((value) => order === value) && (!state || countedStates.includes(state));
}

function shelfPage(value: unknown) {
  const number = typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : value;
  return typeof number === 'number' && Number.isInteger(number) && number > 0 && number <= 2147483647
    ? number
    : undefined;
}

export type ShelfAddressField = 'page' | keyof ShelfTitleFilter | 'type' | 'state' | 'label' | 'cursor';

export function shelfCursor(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= SHELF_CURSOR_MAX_LENGTH ? value : undefined;
}

/** Keep unsupported nonempty selectors visible to the route so it can ask for an explicit correction. */
export function shelfAddressIssues(search: Record<string, unknown>): ShelfAddressField[] {
  const issues: ShelfAddressField[] = [];
  const supplied = (field: ShelfAddressField | 'assets') =>
    search[field] !== undefined && search[field] !== null && search[field] !== '';
  const conflictingTitles = supplied('titleContains') && supplied('titlePrefix');
  for (const field of ['titleContains', 'titlePrefix'] as const) {
    const term = search[field];
    if (
      term !== undefined &&
      term !== '' &&
      (!validShelfTitleTerm(term) ||
        conflictingTitles ||
        search.orderBy !== 'title' ||
        supplied('label') ||
        supplied('assets'))
    )
      issues.push(field);
  }
  if (supplied('type') && !libraryShelfType(search.type)) issues.push('type');
  if (supplied('state') && !libraryEntryStateWrite(typeof search.state === 'string' ? search.state : undefined))
    issues.push('state');
  if (supplied('label') && !(typeof search.label === 'string' && routeId.test(search.label))) issues.push('label');
  if (supplied('cursor') && !shelfCursor(search.cursor)) issues.push('cursor');
  if (
    supplied('page') &&
    (!shelfPage(search.page) ||
      supplied('cursor') ||
      supplied('label') ||
      supplied('assets') ||
      !numberedShelf(
        shelfSort(validateShelfSearch(search)).orderBy,
        typeof search.state === 'string' ? search.state : undefined,
      ))
  )
    issues.push('page');
  return issues;
}

export const shelfAddressKeys = [
  'titleContains',
  'titlePrefix',
  'type',
  'state',
  'label',
  'orderBy',
  'direction',
  'layout',
  'size',
  'columns',
  'cursor',
  'page',
] as const;

/** Keep unrelated address choices, but never apply an old position to a changed filter. */
export function shelfAddressCorrectionHref(
  locale: string,
  search: Record<string, unknown>,
  clear: ShelfAddressField,
): string {
  const params = new URLSearchParams();
  const changesFilter = clear !== 'page' && clear !== 'cursor';
  for (const key of shelfAddressKeys) {
    if (key === clear || (changesFilter && (key === 'cursor' || key === 'page'))) continue;
    const value = search[key];
    if (typeof value === 'string' || typeof value === 'number') params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `/${locale}/library?${query}` : `/${locale}/library`;
}

/** What the shelf's address says. A value that is not one of the documented ones is absent. */
export type ShelfSearch = ShelfTitleFilter & {
  type?: string;
  state?: LibraryEntryStateWrite;
  orderBy?: ShelfSort['orderBy'];
  direction?: ShelfSort['direction'];
  layout?: ShelfLayout;
  size?: ShelfSize;
  columns?: string;
  cursor?: string;
  page?: string;
  label?: string;
};

/** An address plus the explicitness metadata needed to preserve a chosen default in ordinary links. */
export type ShelfPresentationIntent = ShelfSearch & {
  layoutExplicit?: boolean;
  sizeExplicit?: boolean;
  columnsExplicit?: boolean;
};

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' && (values as readonly string[]).includes(value) ? (value as T) : undefined;
}

export function validateShelfSearch(search: Record<string, unknown>): ShelfSearch {
  const state = typeof search.state === 'string' ? libraryEntryStateWrite(search.state) : undefined;
  const orderBy = oneOf(shelfAddressOrders, search.orderBy);
  const direction = oneOf(shelfDirections, search.direction);
  const layout = oneOf(shelfLayouts, search.layout);
  const size = oneOf(shelfSizes, search.size);
  const columns = shelfColumns(search.columns);
  const cursor = shelfCursor(search.cursor);
  const page = shelfPage(search.page);
  const label = typeof search.label === 'string' && routeId.test(search.label) ? search.label : undefined;
  const type = !label ? libraryShelfType(search.type) : undefined;
  return {
    ...(type ? { type } : {}),
    ...(state ? { state } : {}),
    ...(!label && orderBy === 'title' && validShelfTitleTerm(search.titleContains)
      ? { titleContains: search.titleContains.trim() }
      : {}),
    ...(!label && orderBy === 'title' && validShelfTitleTerm(search.titlePrefix)
      ? { titlePrefix: search.titlePrefix.trim() }
      : {}),
    ...(!label && orderBy ? { orderBy } : {}),
    ...(!label && direction ? { direction } : {}),
    ...(layout ? { layout } : {}),
    ...(size ? { size } : {}),
    ...(columns ? { columns } : {}),
    ...(cursor ? { cursor } : !label && page && page > 1 ? { page: String(page) } : {}),
    ...(label ? { label } : {}),
  };
}

/** The layout and grid size to draw: the address's, or the default. */
export function shelfDisplay(search: ShelfSearch): ShelfDisplay {
  const columns = shelfColumns(search.columns);
  return {
    layout: search.layout ?? defaultLayout,
    size: search.size ?? defaultSize,
    ...(columns ? { columns } : {}),
    layoutExplicit: search.layout !== undefined,
    sizeExplicit: search.size !== undefined,
    columnsExplicit: search.columns !== undefined,
  };
}

/** Copy only choices that came from the address into a new navigation intent. */
export function explicitShelfDisplay(display: ShelfDisplay): Partial<ShelfPresentationIntent> {
  return {
    ...(display.layoutExplicit ? { layout: display.layout, layoutExplicit: true } : {}),
    ...(display.sizeExplicit ? { size: display.size, sizeExplicit: true } : {}),
    ...(display.columnsExplicit && display.columns ? { columns: display.columns, columnsExplicit: true } : {}),
  };
}

/** The address of a shelf view. Defaults stay out of it, and the layout and size are kept unless the caller changes them. */
export function shelfHref(
  locale: string,
  view: Omit<ShelfPresentationIntent, 'state' | 'cursor'> & {
    state?: LibraryEntryStateWrite | null;
    orderBy?: ShelfSort['orderBy'];
    direction?: ShelfSort['direction'];
    layout?: ShelfLayout;
    size?: ShelfSize;
    columns?: string;
    /** `undefined` clears an inherited cursor, so the first page's address carries no cursor. */
    cursor?: string | undefined;
  },
): string {
  const params = new URLSearchParams();
  const type = !view.label ? libraryShelfType(view.type) : undefined;
  if (type) params.set('type', type);
  if (view.label) params.set('label', view.label);
  if (view.state) params.set('state', view.state);
  if (!view.label && view.titleContains) params.set('titleContains', view.titleContains);
  if (!view.label && view.titlePrefix) params.set('titlePrefix', view.titlePrefix);
  if (!view.label && view.orderBy) params.set('orderBy', view.orderBy);
  if (!view.label && view.direction) params.set('direction', view.direction);
  if (view.layout && (view.layout !== defaultLayout || view.layoutExplicit)) params.set('layout', view.layout);
  if (view.size && (view.size !== defaultSize || view.sizeExplicit)) params.set('size', view.size);
  const columns = shelfColumns(view.columns);
  if (columns && (view.columnsExplicit || view.columns !== undefined)) params.set('columns', columns);
  if (view.cursor) params.set('cursor', view.cursor);
  else if (!view.label && view.page && Number(view.page) > 1) params.set('page', String(view.page));
  const query = params.toString();
  return query ? `/${locale}/library?${query}` : `/${locale}/library`;
}
