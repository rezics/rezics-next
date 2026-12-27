import { memoizedValue } from '../memoized.ts';
import {
  mergeEditorPreferences,
  validateEditorPreferencePatch,
  validateEditorPreferences,
  type EditorPreferences,
  type EditorPreferencePatch,
} from '@rezics/editor/preferences';
import type { Pool, PoolClient } from 'pg';
import { principalCommandIdentity, noEffect, runCommand } from '../command/command.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { ProblemError } from '../http/problem-error.ts';
import { requestDigest } from '../http/request.ts';
import type { Access, AccessContext, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { resourceAuthorization } from './resource-authorization.ts';
import {
  DEFAULT_NOTIFICATIONS,
  NOTIFICATION_KINDS,
  type NotificationKind,
  type Notifications,
  type NotificationsPatch,
  type OptionalNotificationKind,
} from './notification-kinds.ts';
import { isSidebarSettings, type SidebarSettings } from './sidebar-settings.ts';
import allowed from './preferences-notification-allowed.sql';
import read from './preferences-read.sql';
import set from './preferences-set.sql';
import { declareCommandHistory } from '../history/application/index.ts';
import { preferenceSubjectScope } from '../history/contract/index.ts';

export const SHELF_LAYOUTS = ['grid', 'list', 'table'] as const;
export const SHELF_TABS = ['in_progress', 'planned', 'completed', 'paused', 'dropped', 'all'] as const;
export const SHELF_SORT_FIELDS = [
  'last_activity',
  'added',
  'finished',
  'title',
  'rating',
  'release_date',
  'progress',
] as const;
export const SHELF_SORT_DIRECTIONS = ['asc', 'desc'] as const;
export const SHELF_BOOK_ACTIONS = ['read', 'details', 'contents'] as const;
export const SHELF_GRID_SIZES = ['small', 'medium', 'large'] as const;
export const SHELF_TABLE_COLUMNS = [
  'cover',
  'title',
  'creator',
  'type',
  'status',
  'progress',
  'rating',
  'added',
  'started',
  'finished',
  'last_activity',
] as const;
export const SHELF_MAX_LAYOUTS = 32;
export const SHELF_SCOPE_MAX_LENGTH = 256;
/** `all` or an absolute IRI: a scheme, a colon and no whitespace. */
export const SHELF_SCOPE_PATTERN = '^(?:all|[A-Za-z][A-Za-z0-9+.-]*:\\S+)$';
const scopePattern = new RegExp(SHELF_SCOPE_PATTERN);

export type ShelfLayout = (typeof SHELF_LAYOUTS)[number];
export type ShelfTab = (typeof SHELF_TABS)[number];
export type ShelfSort = {
  field: (typeof SHELF_SORT_FIELDS)[number];
  direction: (typeof SHELF_SORT_DIRECTIONS)[number];
};
export type Shelf = {
  recordAudiences?: Partial<Record<'state' | 'rating' | 'like' | 'follow' | 'collection', 'public' | 'private'>>;
  layouts?: Record<string, ShelfLayout>;
  sorts?: Partial<Record<ShelfTab, ShelfSort>>;
  gridSize?: (typeof SHELF_GRID_SIZES)[number];
  bookAction?: (typeof SHELF_BOOK_ACTIONS)[number];
  tableColumns?: (typeof SHELF_TABLE_COLUMNS)[number][];
};
/** A JSON Merge Patch (RFC 7396) over {@link Shelf}: `null` removes, an array replaces. */
export type ShelfPatch = {
  recordAudiences?: Partial<Record<'state' | 'rating' | 'like' | 'follow' | 'collection', 'public' | 'private'>>;
  layouts?: Record<string, ShelfLayout | null> | null;
  sorts?: Partial<
    Record<ShelfTab, { field?: ShelfSort['field'] | null; direction?: ShelfSort['direction'] | null } | null>
  > | null;
  gridSize?: Shelf['gridSize'] | null;
  bookAction?: Shelf['bookAction'] | null;
  tableColumns?: Shelf['tableColumns'] | null;
};
export type PreferencePageKind = {
  kind: NotificationKind;
  optional: boolean;
  default: boolean;
  enabled: boolean;
};
export type PreferencePageActionName = 'edit' | 'reset';
export type PreferencePageAction = { name: PreferencePageActionName; expectedVersion: number };
/** Bounded Settings projection: catalogue meaning, current values and admitted edit/reset actions. */
export type PreferencePage = {
  version: number;
  kinds: PreferencePageKind[];
  actions: PreferencePageAction[];
};
export type AccountPreferences = {
  spoilerLevel: 0 | 1 | 2;
  suitability: 'blur' | 'show';
  shelf: Shelf;
  editor: EditorPreferences;
  sidebar: SidebarSettings | null;
  notifications: Notifications;
  version: number;
};
export function DEFAULT_ACCOUNT_PREFERENCES(): Readonly<AccountPreferences> {
  return memoizedValue(DEFAULT_ACCOUNT_PREFERENCES, () =>
    Object.freeze({
      spoilerLevel: 0,
      suitability: 'blur',
      shelf: Object.freeze({}),
      editor: Object.freeze({}),
      sidebar: null,
      notifications: DEFAULT_NOTIFICATIONS,
      version: 0,
    }),
  );
}
export const READING_SPOILER_LEVELS = [0, 1, 2] as const;
export const READING_SUITABILITY = ['blur', 'show'] as const;
export const READING_DEFAULTS = Object.freeze({ spoilerLevel: 0, suitability: 'blur' } as const);
export type PreferenceActionAdvice =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: 'not_authorized' };
export type PreferenceReadingAdvice = {
  viewerState: 'current';
  allowedActions: { read: PreferenceActionAdvice; update: PreferenceActionAdvice };
  reading: {
    supported: { spoilerLevels: Array<0 | 1 | 2>; suitability: Array<'blur' | 'show'> };
    effective: { spoilerLevel: 0 | 1 | 2; suitability: 'blur' | 'show' };
    defaults: { spoilerLevel: 0; suitability: 'blur' };
  };
};
export const SHELF_ADVICE_DEFAULTS: Readonly<Shelf> = Object.freeze({});
export type PreferenceShelfAdvice = {
  supported: {
    layouts: Array<(typeof SHELF_LAYOUTS)[number]>;
    tabs: Array<(typeof SHELF_TABS)[number]>;
    sortFields: Array<(typeof SHELF_SORT_FIELDS)[number]>;
    sortDirections: Array<(typeof SHELF_SORT_DIRECTIONS)[number]>;
    gridSizes: Array<(typeof SHELF_GRID_SIZES)[number]>;
    bookActions: Array<(typeof SHELF_BOOK_ACTIONS)[number]>;
    tableColumns: Array<(typeof SHELF_TABLE_COLUMNS)[number]>;
  };
  limits: {
    maxLayouts: typeof SHELF_MAX_LAYOUTS;
    scopeMaxLength: typeof SHELF_SCOPE_MAX_LENGTH;
    scopePattern: typeof SHELF_SCOPE_PATTERN;
  };
  effective: Shelf;
  defaults: Shelf;
};
export type PreferencePageObservation = PreferenceReadingAdvice & { shelfAdvice: PreferenceShelfAdvice };

function copyShelf(shelf: Shelf): Shelf {
  return {
    ...(shelf.recordAudiences !== undefined ? { recordAudiences: { ...shelf.recordAudiences } } : {}),
    ...(shelf.layouts !== undefined ? { layouts: { ...shelf.layouts } } : {}),
    ...(shelf.sorts !== undefined ? { sorts: structuredClone(shelf.sorts) } : {}),
    ...(shelf.gridSize !== undefined ? { gridSize: shelf.gridSize } : {}),
    ...(shelf.bookAction !== undefined ? { bookAction: shelf.bookAction } : {}),
    ...(shelf.tableColumns !== undefined ? { tableColumns: [...shelf.tableColumns] } : {}),
  };
}

/** Display guidance for Reading. Command authorization still runs at write time. */
export function projectReadingAdvice(
  values: Pick<AccountPreferences, 'spoilerLevel' | 'suitability'>,
  input: { writable: boolean },
): PreferenceReadingAdvice {
  return {
    viewerState: 'current',
    allowedActions: {
      read: { allowed: true },
      update: input.writable ? { allowed: true } : { allowed: false, reason: 'not_authorized' },
    },
    reading: {
      supported: { spoilerLevels: [...READING_SPOILER_LEVELS], suitability: [...READING_SUITABILITY] },
      effective: { spoilerLevel: values.spoilerLevel, suitability: values.suitability },
      defaults: { spoilerLevel: READING_DEFAULTS.spoilerLevel, suitability: READING_DEFAULTS.suitability },
    },
  };
}

/** Stored-value catalogues, empty native defaults, and the current shelf. Edit/reset use shared update advice. */
export function projectShelfAdvice(shelf: Shelf): PreferenceShelfAdvice {
  return {
    supported: {
      layouts: [...SHELF_LAYOUTS],
      tabs: [...SHELF_TABS],
      sortFields: [...SHELF_SORT_FIELDS],
      sortDirections: [...SHELF_SORT_DIRECTIONS],
      gridSizes: [...SHELF_GRID_SIZES],
      bookActions: [...SHELF_BOOK_ACTIONS],
      tableColumns: [...SHELF_TABLE_COLUMNS],
    },
    limits: {
      maxLayouts: SHELF_MAX_LAYOUTS,
      scopeMaxLength: SHELF_SCOPE_MAX_LENGTH,
      scopePattern: SHELF_SCOPE_PATTERN,
    },
    effective: copyShelf(shelf),
    defaults: { ...SHELF_ADVICE_DEFAULTS },
  };
}
export type PreferenceChange = {
  expectedVersion: number;
  spoilerLevel?: 0 | 1 | 2;
  suitability?: 'blur' | 'show';
  shelf?: ShelfPatch | null;
  editor?: EditorPreferencePatch | null;
  sidebar?: SidebarSettings | null;
  notifications?: NotificationsPatch | null;
};

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const member = (values: readonly unknown[], value: unknown) => values.includes(value);
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const validScope = (key: string) => key.length <= SHELF_SCOPE_MAX_LENGTH && scopePattern.test(key);

/** Only optional catalogue entries accept overrides. */
function validNotificationsPatch(patch: unknown): patch is NotificationsPatch {
  return (
    isObject(patch) &&
    Object.entries(patch).every(
      ([kind, value]) =>
        NOTIFICATION_KINDS.some((entry) => entry.kind === kind && entry.optional) &&
        (value === null || typeof value === 'boolean'),
    )
  );
}

function effectiveNotifications(overrides: NotificationsPatch): Notifications {
  return Object.fromEntries(
    NOTIFICATION_KINDS.filter(({ optional }) => optional).map((entry) => [
      entry.kind,
      overrides[entry.kind as keyof Notifications] ?? entry.default,
    ]),
  ) as Notifications;
}

function notificationOverrides(notifications: Notifications): NotificationsPatch {
  return Object.fromEntries(
    Object.entries(notifications).filter(
      ([kind, value]) => value !== DEFAULT_NOTIFICATIONS[kind as keyof Notifications],
    ),
  );
}

const preferencePageActions = ['edit', 'reset'] as const;

/** In-memory catalogue projection. Edit and reset advice comes from the current update observation. */
export function projectPreferencePage(
  preferences: Pick<AccountPreferences, 'notifications' | 'version'>,
  input: { writable: boolean },
): PreferencePage {
  return {
    version: preferences.version,
    kinds: NOTIFICATION_KINDS.map((entry) => ({
      kind: entry.kind,
      optional: entry.optional,
      default: entry.default,
      enabled: entry.optional ? preferences.notifications[entry.kind as OptionalNotificationKind] : true,
    })),
    actions: input.writable
      ? preferencePageActions.map((name) => ({ name, expectedVersion: preferences.version }))
      : [],
  };
}

export function withPreferencePage<T extends Pick<AccountPreferences, 'notifications' | 'version'>>(
  preferences: T,
  input: { writable: boolean },
): T & { page: PreferencePage } {
  return { ...preferences, page: projectPreferencePage(preferences, input) };
}

/** One 200 envelope: catalogue `page` plus Reading and shelf observation on the shared viewer/actions. */
export function withReadingPreferencePage(
  preferences: AccountPreferences,
  input: { writable: boolean },
): AccountPreferences & { page: PreferencePage } & PreferencePageObservation {
  return {
    ...withPreferencePage(preferences, input),
    ...projectReadingAdvice(preferences, input),
    shelfAdvice: projectShelfAdvice(preferences.shelf),
  };
}

/** One joined account/preference seek on the recipient's route, including suspended accounts. */
export async function notificationAllowed(
  client: Pick<Pool | PoolClient, 'query'>,
  input: { recipient: string; kind: string },
): Promise<boolean> {
  const entry = NOTIFICATION_KINDS.find(({ kind }) => kind === input.kind);
  if (!entry) throw new TypeError('Unknown notification kind');
  const route = routeOf(input.recipient);
  if (route === null) return false;
  const [row] = await allowed.run(client, { route, account_id: input.recipient });
  if (!row || row.state === 'deleted' || row.state === 'pending') return false;
  return (
    !entry.optional ||
    effectiveNotifications((row.notifications ?? {}) as NotificationsPatch)[entry.kind as keyof Notifications]
  );
}

function validRecordAudiences(value: unknown) {
  return (
    value === undefined ||
    (isObject(value) &&
      onlyKeys(value, ['state', 'rating', 'like', 'follow', 'collection']) &&
      Object.values(value).every((item) => item === 'private' || item === 'public'))
  );
}

/** Shape of a patch: every known part may be `null`; unknown keys are refused at every level. */
export function validShelfPatch(patch: unknown): boolean {
  if (
    !isObject(patch) ||
    !onlyKeys(patch, ['layouts', 'sorts', 'gridSize', 'bookAction', 'tableColumns', 'recordAudiences'])
  )
    return false;
  if (!validRecordAudiences(patch.recordAudiences)) return false;
  const { layouts, sorts, gridSize, bookAction, tableColumns } = patch;
  if (layouts !== undefined && layouts !== null) {
    if (!isObject(layouts)) return false;
    for (const [key, value] of Object.entries(layouts))
      if (!validScope(key) || (value !== null && !member(SHELF_LAYOUTS, value))) return false;
  }
  if (sorts !== undefined && sorts !== null) {
    if (!isObject(sorts) || !onlyKeys(sorts, SHELF_TABS)) return false;
    for (const entry of Object.values(sorts)) {
      if (entry === null) continue;
      if (!isObject(entry) || !onlyKeys(entry, ['field', 'direction'])) return false;
      if (entry.field != null && !member(SHELF_SORT_FIELDS, entry.field)) return false;
      if (entry.direction != null && !member(SHELF_SORT_DIRECTIONS, entry.direction)) return false;
    }
  }
  if (gridSize != null && !member(SHELF_GRID_SIZES, gridSize)) return false;
  if (bookAction != null && !member(SHELF_BOOK_ACTIONS, bookAction)) return false;
  return tableColumns == null || Array.isArray(tableColumns);
}

/** Rules for a stored shelf: complete sort entries, bounded maps, distinct ordered columns. */
function validShelf(shelf: unknown): shelf is Shelf {
  if (
    !isObject(shelf) ||
    !onlyKeys(shelf, ['layouts', 'sorts', 'gridSize', 'bookAction', 'tableColumns', 'recordAudiences'])
  )
    return false;
  if (!validRecordAudiences(shelf.recordAudiences)) return false;
  const { layouts, sorts, gridSize, bookAction, tableColumns } = shelf;
  if (layouts !== undefined) {
    if (!isObject(layouts) || Object.keys(layouts).length > SHELF_MAX_LAYOUTS) return false;
    for (const [key, value] of Object.entries(layouts))
      if (!validScope(key) || !member(SHELF_LAYOUTS, value)) return false;
  }
  if (sorts !== undefined) {
    if (!isObject(sorts) || !onlyKeys(sorts, SHELF_TABS)) return false;
    for (const entry of Object.values(sorts))
      if (
        !isObject(entry) ||
        !onlyKeys(entry, ['field', 'direction']) ||
        !member(SHELF_SORT_FIELDS, entry.field) ||
        !member(SHELF_SORT_DIRECTIONS, entry.direction)
      )
        return false;
  }
  if (gridSize !== undefined && !member(SHELF_GRID_SIZES, gridSize)) return false;
  if (bookAction !== undefined && !member(SHELF_BOOK_ACTIONS, bookAction)) return false;
  if (tableColumns !== undefined)
    if (
      !Array.isArray(tableColumns) ||
      tableColumns.length < 1 ||
      tableColumns.length > SHELF_TABLE_COLUMNS.length ||
      new Set(tableColumns).size !== tableColumns.length ||
      !tableColumns.every((column) => member(SHELF_TABLE_COLUMNS, column))
    )
      return false;
  return true;
}

/** RFC 7396 over in-memory values. */
function mergePatch(target: Json | undefined, patch: Json): Json | undefined {
  if (patch === null) return undefined;
  if (typeof patch !== 'object' || Array.isArray(patch)) return patch;
  const base: { [key: string]: Json } =
    target !== null && typeof target === 'object' && !Array.isArray(target) ? { ...target } : {};
  for (const [key, value] of Object.entries(patch)) {
    const merged = mergePatch(base[key], value);
    if (merged === undefined) delete base[key];
    else base[key] = merged;
  }
  return base;
}

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item) =>
    isObject(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : item,
  );

/** The shelf after a patch, or `null` when the patch or the merged result breaks a rule. */
export function mergeShelf(stored: Shelf, patch: ShelfPatch | null): Shelf | null {
  if (patch === null) return {};
  if (!validShelfPatch(patch)) return null;
  const merged = mergePatch(stored as Json, patch as Json) as unknown;
  return validShelf(merged) ? merged : null;
}

/** One account-key seek, at most one row; missing storage means the defaults. */
export async function readAccountPreferences(
  client: Pick<Pool | PoolClient, 'query'>,
  accountId: string,
): Promise<AccountPreferences> {
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('invalid_request');
  const row = await read.run(client, { route, account_id: accountId });
  if (!row) return { ...DEFAULT_ACCOUNT_PREFERENCES(), shelf: {}, notifications: { ...DEFAULT_NOTIFICATIONS } };
  if (row.sidebar !== null && !isSidebarSettings(row.sidebar)) throw new Error('Invalid stored sidebar settings');
  return {
    ...row,
    sidebar: row.sidebar,
    spoilerLevel: row.spoilerLevel as 0 | 1 | 2,
    suitability: row.suitability as 'blur' | 'show',
    shelf: row.shelf as Shelf,
    editor: validateEditorPreferences(row.editor) ? row.editor : {},
    notifications: effectiveNotifications(row.notifications as NotificationsPatch),
  };
}

/** Serializable read/compare/write touches one preference row and the command receipt.
 * The acting account alone owns this state, including in an operator-opened session.
 */
export function createPreferenceCommands(config: { pool: Pool; access: Access; clock: () => Date }) {
  return {
    async setPreferences(
      context: AccessContext & { actor: Actor },
      input: PreferenceChange & { accountId: string; key: string },
    ) {
      input = structuredClone(input);
      const { actor } = context;
      if (actor.kind !== 'account' || actor.accountId !== input.accountId || context.pool !== config.pool)
        throw new ProblemError('forbidden');
      const route = routeOf(input.accountId);
      if (
        route === null ||
        !Number.isInteger(input.expectedVersion) ||
        input.expectedVersion < 0 ||
        input.expectedVersion > 2147483646 ||
        (input.spoilerLevel !== undefined && ![0, 1, 2].includes(input.spoilerLevel)) ||
        (input.suitability !== undefined && !['blur', 'show'].includes(input.suitability)) ||
        (input.shelf != null && !validShelfPatch(input.shelf)) ||
        (input.editor !== undefined && !validateEditorPreferencePatch(input.editor)) ||
        (input.sidebar != null && !isSidebarSettings(input.sidebar)) ||
        (input.notifications != null && !validNotificationsPatch(input.notifications)) ||
        Object.keys(input).some(
          (key) =>
            ![
              'accountId',
              'key',
              'expectedVersion',
              'spoilerLevel',
              'suitability',
              'shelf',
              'editor',
              'sidebar',
              'notifications',
            ].includes(key),
        )
      )
        throw new ProblemError('invalid_request');
      const partition = partitionOf(route);
      const authorization = resourceAuthorization({
        access: config.access,
        actor,
        action: 'account:update',
        anchor: { resource: { route, id: input.accountId }, validate: async () => true },
        context: { ...context, partition },
      });
      return runCommand(
        config.pool,
        {
          partition,
          ...principalCommandIdentity(actor),
          deadline: context.deadline,
          clock: config.clock,
          authorization,
          receipt: {
            kind: 'access.account.preferences',
            key: input.key,
            digest: requestDigest('account.set_preferences', actor, input),
          },
        },
        async (tx) => {
          const current = await readAccountPreferences(tx, input.accountId);
          if (current.version !== input.expectedVersion) throw new ProblemError('conflict');
          const shelf = input.shelf === undefined ? current.shelf : mergeShelf(current.shelf, input.shelf);
          if (shelf === null) throw new ProblemError('invalid_request');
          const editor =
            input.editor === undefined ? current.editor : mergeEditorPreferences(current.editor, input.editor);
          if (editor === null) throw new ProblemError('invalid_request');
          const next = {
            ...current,
            spoilerLevel: input.spoilerLevel ?? current.spoilerLevel,
            suitability: input.suitability ?? current.suitability,
            shelf,
            editor,
            sidebar: input.sidebar === undefined ? current.sidebar : input.sidebar,
            notifications:
              input.notifications === undefined
                ? current.notifications
                : effectiveNotifications(
                    (mergePatch(notificationOverrides(current.notifications) as Json, input.notifications as Json) ??
                      {}) as NotificationsPatch,
                  ),
          };
          const hasChanges =
            next.spoilerLevel !== current.spoilerLevel ||
            next.suitability !== current.suitability ||
            canonical(next.shelf) !== canonical(current.shelf) ||
            canonical(next.editor) !== canonical(current.editor) ||
            (next.sidebar !== current.sidebar && canonical(next.sidebar) !== canonical(current.sidebar)) ||
            canonical(next.notifications) !== canonical(current.notifications);
          const history = preferenceSubjectScope(route, input.accountId);
          await declareCommandHistory(tx, 'access.account.preferences', {
            response: history.response,
            events: hasChanges ? history.events : [],
          });
          if (!hasChanges) return noEffect(next);
          const changed = await set.run(tx, {
            route,
            account_id: input.accountId,
            spoiler_level: next.spoilerLevel,
            suitability: next.suitability,
            shelf: next.shelf,
            editor: next.editor,
            sidebar: next.sidebar === null ? null : jsonObjectParameter(next.sidebar),
            notifications: notificationOverrides(next.notifications),
            expected_version: input.expectedVersion,
          });
          if (!changed) throw new ProblemError('conflict');
          next.version = changed.version;
          return {
            value: next,
            events: [
              {
                type: 'com.rezics.access.account-updated.v1',
                subject: input.accountId,
                data: { accountId: input.accountId },
              },
            ],
          };
        },
      );
    },
  };
}
