import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useId, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import { ResourceDetails } from '../resource-details';
import { SupportReference } from '../resource-identifier';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { Button } from '@rezics/ui/shadcn/button';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  libraryOrderFromShelf,
  shelfColumnIds,
  shelfColumnLabel,
  shelfOrderFromLibrary,
  unsupportedShelfColumns,
  unsupportedShelfSorts,
  type PersonalShelfColumnId,
} from './adapters/library.ts';
import type { ReadingIO } from './reading-preferences';
import {
  ownerMayChangeShelf,
  shelfPreferenceColumns,
  shelfPreferenceSortFields,
  shelfPreferenceTabs,
  type NativePreferenceFailure,
  type PreferenceChange,
  type ReadingAdvice,
  type ReadingPreferences,
  type ShelfAdvice,
  type ShelfPreferencePatch,
  type ShelfPreferenceSort,
  type ShelfPreferenceTab,
  type ShelfPreferences,
} from './preferences';
import { useSettingsCurrent, useSettingsReadCurrent, useSettingsSessionOwner } from './settings-session-owner';
import { ShelfTypeDefaults } from './shelf-type-defaults/editor';
import type { ShelfTypesCurrentRead } from './ports/library';
import { useSettingsNavigationDraft } from './ports/navigation-draft';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { preferenceRetryDeadline, usePreferenceRetry } from './preference-failure-retry';
import { withManagedReadDeadline } from './managed-read-deadline';
import type { SettingsAmbient } from './ports/ambient';
import { nativePreferenceFailureDetails } from './collection-privacy-data';

const personalColumn = {
  cover: 'cover',
  title: 'title',
  creator: undefined,
  type: 'type',
  status: 'status',
  progress: 'progress',
  rating: undefined,
  added: 'added',
  started: undefined,
  finished: 'finished',
  last_activity: 'lastActivity',
} as const satisfies Record<(typeof shelfPreferenceColumns)[number], PersonalShelfColumnId | undefined>;

const appColumns = [...shelfColumnIds];
const tabs = [...shelfPreferenceTabs];
const fields = [...shelfPreferenceSortFields];
const defaultSortChoice = '__default';

type ShelfDraft = {
  layout: 'grid' | 'list' | 'table';
  layouts: NonNullable<ShelfPreferences['layouts']>;
  gridSize: 'small' | 'medium' | 'large';
  bookAction: NonNullable<ShelfPreferences['bookAction']>;
  columns: PersonalShelfColumnId[];
  sorts: Record<ShelfPreferenceTab, string>;
};
type Pending = {
  input: Readonly<PreferenceChange>;
  draft: ShelfDraft;
  dirty: Set<string>;
  reset: boolean;
};
type ShelfIssue =
  | 'read:closed'
  | 'read:preparing'
  | 'read:forbidden'
  | 'read:unavailable'
  | 'read:malformed_advice'
  | 'read:inconsistent'
  | 'write:closed'
  | 'write:preparing'
  | 'write:forbidden'
  | 'write:unavailable'
  | 'write:invalid'
  | 'write:unknown_outcome'
  | 'stale_version';
type ShelfPageRead = {
  preferences: ReadingPreferences | undefined;
  issue?: ShelfIssue;
  failure?: NativePreferenceFailure;
};
type ShelfResponseState = {
  reason: ShelfIssue | undefined;
  failure: NativePreferenceFailure | undefined;
  retryAt: number;
};
type ShelfState = {
  known: { shelf: ShelfPreferences; version: number };
  advice: ReadingAdvice | undefined;
  current: boolean;
  draft: ShelfDraft;
  dirty: Set<string>;
  pending: Pending | null;
  comparison: Pending | null;
  confirmedWrite: Pending | null;
  writeReceipt: { shelf: ShelfPreferences; version: number } | null;
  phase: 'idle' | 'saving' | 'saved' | 'uncertain' | 'conflict' | 'review' | 'failed';
  readResponse: ShelfResponseState;
  writeResponse: ShelfResponseState;
  readBusy: boolean;
  writeBusy: boolean;
};
type ShelfOwner = {
  isCurrent?: () => boolean;
  canRead: () => boolean;
  canWrite: () => boolean;
  version: () => number;
  onVersionChange: (version: number) => void;
};

function shelfResponse(now: number, reason?: ShelfIssue, failure?: NativePreferenceFailure): ShelfResponseState {
  return { reason, failure, retryAt: preferenceRetryDeadline(failure?.retryAfter, now) };
}

function shelfTransportFailure(error: unknown): NativePreferenceFailure {
  if (isRedirect(error) || isNotFound(error)) throw error;
  return error instanceof DOMException && error.name === 'TimeoutError' && error.message === 'Account read timed out'
    ? { status: null, code: 'local_timeout' }
    : nativePreferenceFailureDetails(error);
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function draftFrom(shelf: ShelfPreferences): ShelfDraft {
  const columns = shelf.tableColumns
    ? shelf.tableColumns.flatMap((column) => {
        const mapped = personalColumn[column];
        return mapped ? [mapped] : [];
      })
    : appColumns;
  const selected = new Set<PersonalShelfColumnId>(['title', ...columns]);
  const sorts = Object.fromEntries(
    tabs.map((tab) => {
      const stored = shelf.sorts?.[tab];
      const order = libraryOrderFromShelf(stored);
      return [
        tab,
        order
          ? `${shelfOrderFromLibrary(order).field}:${order.direction}`
          : stored
            ? `unsupported:${stored.field}`
            : defaultSortChoice,
      ];
    }),
  ) as Record<ShelfPreferenceTab, string>;
  return {
    layout: shelf.layouts?.all ?? 'grid',
    layouts: { ...shelf.layouts },
    gridSize: shelf.gridSize ?? 'medium',
    bookAction: shelf.bookAction ?? 'read',
    columns: appColumns.filter((column) => selected.has(column)),
    sorts,
  };
}

/** Refresh clean fields while preserving only the person's explicit edits. */
function rebaseDraft(shelf: ShelfPreferences, draft: ShelfDraft, dirty: Set<string>): ShelfDraft {
  const next = draftFrom(shelf);
  if (dirty.has('layout')) next.layout = draft.layout;
  if (dirty.has('bookAction')) next.bookAction = draft.bookAction;
  if (dirty.has('gridSize')) next.gridSize = draft.gridSize;
  if (dirty.has('columns')) next.columns = draft.columns;
  for (const tab of tabs) if (dirty.has(`sort:${tab}`)) next.sorts[tab] = draft.sorts[tab];
  for (const key of dirty) {
    if (!key.startsWith('layout:')) continue;
    const scope = key.slice(7);
    delete next.layouts[scope];
    if (draft.layouts[scope]) next.layouts[scope] = draft.layouts[scope];
  }
  return next;
}

function nativeColumnList(
  shelf: ShelfPreferences,
  selected: PersonalShelfColumnId[],
): NonNullable<ShelfPreferences['tableColumns']> {
  const chosen = new Set<PersonalShelfColumnId>(['title', ...selected]);
  const existing = shelf.tableColumns ?? [];
  const retained = existing.filter((column) => {
    const mapped = personalColumn[column];
    return mapped ? chosen.has(mapped) : true;
  });
  const present = new Set(retained);
  const additions = shelfPreferenceColumns.filter((column) => {
    const mapped = personalColumn[column];
    return mapped !== undefined && chosen.has(mapped) && !present.has(column);
  });
  return [...retained, ...additions];
}

function patchFor(shelf: ShelfPreferences, draft: ShelfDraft, dirty: Set<string>): ShelfPreferencePatch {
  const patch: ShelfPreferencePatch = {};
  const layouts: NonNullable<ShelfPreferencePatch['layouts']> = {};
  if (dirty.has('layout') && shelf.layouts?.all !== draft.layout) layouts.all = draft.layout;
  for (const key of dirty) {
    if (!key.startsWith('layout:')) continue;
    const scope = key.slice(7);
    if (shelf.layouts?.[scope] !== draft.layouts[scope]) layouts[scope] = draft.layouts[scope] ?? null;
  }
  if (Object.keys(layouts).length) patch.layouts = layouts;
  if (dirty.has('bookAction') && (shelf.bookAction ?? 'read') !== draft.bookAction) patch.bookAction = draft.bookAction;
  if (dirty.has('gridSize') && shelf.gridSize !== draft.gridSize) patch.gridSize = draft.gridSize;
  if (dirty.has('columns')) {
    const columns = nativeColumnList(shelf, draft.columns);
    if (columns.length && !same(columns, shelf.tableColumns)) patch.tableColumns = columns;
  }
  const sorts: NonNullable<ShelfPreferencePatch['sorts']> = {};
  for (const tab of tabs) {
    if (!dirty.has(`sort:${tab}`)) continue;
    const choice = draft.sorts[tab];
    if (choice.startsWith('unsupported:')) continue;
    const stored = shelf.sorts?.[tab];
    if (choice === defaultSortChoice) {
      if (stored) sorts[tab] = null;
      continue;
    }
    const [field, direction] = choice.split(':');
    if (
      fields.includes(field as never) &&
      (direction === 'asc' || direction === 'desc') &&
      !same(stored, { field, direction })
    )
      sorts[tab] = { field: field as ShelfPreferenceSort['field'], direction };
  }
  if (Object.keys(sorts).length) patch.sorts = sorts;
  return patch;
}

function currentPage(page: Awaited<ReturnType<ReadingIO['read']>>): ShelfPageRead {
  if (!page.signedIn) return { preferences: undefined, issue: 'read:forbidden' as const };
  if (!('preferences' in page)) {
    const issue =
      page.state === 'closed' || page.failure.code === 'platform_closed'
        ? 'read:closed'
        : page.state === 'preparing' || page.failure.code === 'platform_preparing'
          ? 'read:preparing'
          : page.failure.status === 401 || page.failure.status === 403
            ? 'read:forbidden'
            : 'read:unavailable';
    return { preferences: undefined, issue: issue as ShelfIssue, failure: page.failure };
  }
  if (page.preferences.advice?.allowedActions.read.allowed === false)
    return { preferences: undefined, issue: 'read:forbidden' as const };
  return {
    preferences: page.preferences,
    ...(!page.preferences.advice?.shelfAdvice ? { issue: 'read:malformed_advice' as const } : {}),
  };
}

function deniedShelfUpdate(advice: ReadingAdvice | undefined): ReadingAdvice | undefined {
  return advice
    ? {
        ...advice,
        allowedActions: { ...advice.allowedActions, update: { allowed: false, reason: 'not_authorized' } },
      }
    : undefined;
}

function frozenShelfPatch(shelf: ShelfPreferencePatch | null): ShelfPreferencePatch | null {
  if (shelf === null) return null;
  const layouts = shelf.layouts && shelf.layouts !== null ? Object.freeze({ ...shelf.layouts }) : shelf.layouts;
  const sorts =
    shelf.sorts && shelf.sorts !== null
      ? Object.freeze(
          Object.fromEntries(
            Object.entries(shelf.sorts).map(([tab, sort]) => [tab, sort && Object.freeze({ ...sort })]),
          ),
        )
      : shelf.sorts;
  const tableColumns = Array.isArray(shelf.tableColumns) ? [...shelf.tableColumns] : shelf.tableColumns;
  if (Array.isArray(tableColumns)) Object.freeze(tableColumns);
  return Object.freeze({
    ...shelf,
    ...(layouts !== undefined ? { layouts } : {}),
    ...(sorts !== undefined ? { sorts } : {}),
    ...(tableColumns !== undefined ? { tableColumns } : {}),
  });
}

function requestedShelfMatches(requested: ShelfPreferencePatch | null | undefined, actual: ShelfPreferences): boolean {
  if (requested === null) return !Object.keys(actual).length;
  if (!requested) return true;
  return (
    (requested.layouts === null
      ? actual.layouts === undefined
      : !requested.layouts ||
        Object.entries(requested.layouts).every(([scope, layout]) =>
          layout === null ? actual.layouts?.[scope] === undefined : actual.layouts?.[scope] === layout,
        )) &&
    (requested.sorts === null
      ? actual.sorts === undefined
      : !requested.sorts ||
        Object.entries(requested.sorts).every(([tab, sort]) =>
          sort === null
            ? actual.sorts?.[tab as ShelfPreferenceTab] === undefined
            : same(actual.sorts?.[tab as ShelfPreferenceTab], sort),
        )) &&
    (requested.gridSize === undefined || actual.gridSize === (requested.gridSize ?? undefined)) &&
    (requested.bookAction === undefined || actual.bookAction === (requested.bookAction ?? undefined)) &&
    (requested.tableColumns === undefined || same(actual.tableColumns, requested.tableColumns ?? undefined))
  );
}

function bookActionName(action: ShelfDraft['bookAction']) {
  switch (action) {
    case 'read':
      return m.settings_shelf_book_read();
    case 'details':
      return m.settings_shelf_book_details();
    case 'contents':
      return m.settings_shelf_book_contents();
  }
}

function shelfReadSummary(shelf: ShelfPreferences) {
  return (
    <dl className="space-y-2 text-sm">
      <div>
        <dt className="font-medium">{m.settings_shelf_book_action()}</dt>
        <dd>{bookActionName(shelf.bookAction ?? 'read')}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.settings_shelf_layout()}</dt>
        <dd>{shelf.layouts?.all ? layoutName(shelf.layouts.all) : m.settings_shelf_inherited()}</dd>
      </div>
      <div>
        <dt className="font-medium">{m.settings_shelf_size()}</dt>
        <dd>
          {shelf.gridSize
            ? shelf.gridSize === 'small'
              ? m.library_size_small()
              : shelf.gridSize === 'large'
                ? m.library_size_large()
                : m.library_size_medium()
            : m.settings_shelf_inherited()}
        </dd>
      </div>
      <div>
        <dt className="font-medium">{m.settings_shelf_columns()}</dt>
        <dd>{shelf.tableColumns?.join(', ') ?? m.settings_shelf_inherited()}</dd>
      </div>
      {tabs.map((tab) => (
        <div key={tab}>
          <dt className="font-medium">{m.settings_shelf_order({ tab: tabLabel(tab) })}</dt>
          <dd>
            {shelf.sorts?.[tab]
              ? sortLabel(shelf.sorts[tab].field, shelf.sorts[tab].direction)
              : m.settings_shelf_inherited()}
          </dd>
        </div>
      ))}
      {Object.entries(shelf.layouts ?? {})
        .filter(([scope]) => scope !== 'all')
        .map(([scope, layout]) => (
          <div key={scope}>
            <dt className="font-medium">
              <code>{scope}</code>
            </dt>
            <dd>{layoutName(layout)}</dd>
          </div>
        ))}
    </dl>
  );
}

function executableSorts(supported: ShelfAdvice['supported'] | undefined) {
  return (['last_activity', 'added', 'finished', 'rating', 'title'] as const).filter((field) =>
    supported?.sortFields.includes(field),
  );
}

function choiceAdmitted(
  draft: ShelfDraft,
  advice: ReadingAdvice | undefined,
  dirty: Set<string>,
  baseline?: ShelfPreferences,
): boolean {
  const shelfAdvice = advice?.shelfAdvice;
  if (!shelfAdvice) return false;
  const { supported, limits } = shelfAdvice;
  const original = baseline ? draftFrom(baseline) : undefined;
  if (
    dirty.has('layout') &&
    (!baseline || baseline.layouts?.all !== draft.layout) &&
    !supported.layouts.includes(draft.layout)
  )
    return false;
  if (
    dirty.has('bookAction') &&
    (!baseline || (baseline.bookAction ?? 'read') !== draft.bookAction) &&
    !supported.bookActions.includes(draft.bookAction)
  )
    return false;
  if (
    dirty.has('gridSize') &&
    (!baseline || baseline.gridSize !== draft.gridSize) &&
    !supported.gridSizes.includes(draft.gridSize)
  )
    return false;
  for (const key of dirty) {
    if (!key.startsWith('layout:')) continue;
    const scope = key.slice(7);
    const layout = draft.layouts[scope];
    if (baseline && baseline.layouts?.[scope] === layout) continue;
    if (!layout) continue;
    if (
      scope === 'all' ||
      scope.length > limits.scopeMaxLength ||
      !new RegExp(limits.scopePattern).test(scope) ||
      !supported.layouts.includes(layout)
    )
      return false;
  }
  for (const tab of tabs) {
    if (!dirty.has(`sort:${tab}`) || (baseline && original?.sorts[tab] === draft.sorts[tab])) continue;
    const choice = draft.sorts[tab];
    if (choice === defaultSortChoice || choice.startsWith('unsupported:')) continue;
    const [field, direction] = choice.split(':');
    if (
      !supported.sortFields.some((supportedField) => supportedField === field) ||
      !supported.sortDirections.some((supportedDirection) => supportedDirection === direction)
    )
      return false;
  }
  return true;
}

/** Versioned shelf editor: drafts stay local until save, and uncertain writes retain their exact command. */
export class ShelfPreferenceDraftRecovery {
  private state: ShelfState;
  private listeners = new Set<() => void>();
  private retired = false;
  private generation = 0;

  constructor(
    initial: ReadingPreferences,
    private io: ReadingIO,
    private owner: ShelfOwner,
    private ambient: SettingsAmbient,
  ) {
    const shelf = initial.shelf ?? {};
    this.state = {
      known: { shelf, version: initial.version },
      advice: initial.advice,
      current: true,
      draft: draftFrom(shelf),
      dirty: new Set(),
      pending: null,
      comparison: null,
      confirmedWrite: null,
      writeReceipt: null,
      phase: 'idle',
      readResponse: this.response(),
      writeResponse: this.response(),
      readBusy: false,
      writeBusy: false,
    };
  }

  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    if (this.retired) return () => {};
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  activate() {
    this.retired = false;
    this.generation++;
  }
  dispose() {
    this.retired = true;
    this.generation++;
    this.listeners.clear();
  }
  private active(generation = this.generation) {
    return !this.retired && generation === this.generation && (this.owner.isCurrent?.() ?? true);
  }
  canRetryOriginal = () =>
    this.active() &&
    this.owner.canWrite() &&
    this.state.phase === 'uncertain' &&
    this.state.pending !== null &&
    this.owner.version() <= this.state.known.version &&
    ownerMayChangeShelf(this.state.advice) &&
    !this.state.readBusy &&
    !this.state.writeBusy &&
    !this.waiting(this.state.writeResponse);
  canSubmit = () =>
    this.writable() &&
    !this.state.pending &&
    (!this.state.comparison || this.state.phase === 'review') &&
    this.state.phase !== 'conflict' &&
    !this.state.readBusy &&
    !this.state.writeBusy &&
    !this.waiting(this.state.writeResponse);
  hasChanges = () => Object.keys(patchFor(this.state.known.shelf, this.state.draft, this.state.dirty)).length > 0;
  needsNavigationDecision = () => this.state.pending !== null || this.state.comparison !== null || this.hasChanges();

  private update(patch: Partial<ShelfState>) {
    if (this.retired) return;
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  observe(current: ReadingPreferences) {
    const { known, dirty, phase, readBusy, writeBusy } = this.state;
    if (
      !this.active() ||
      !this.owner.canRead() ||
      (phase !== 'idle' && phase !== 'saved' && phase !== 'review') ||
      readBusy ||
      writeBusy ||
      !this.state.current ||
      this.state.pending ||
      current.version <= known.version ||
      current.version < this.owner.version() ||
      !current.advice?.shelfAdvice
    )
      return;
    const shelf = current.shelf ?? {};
    this.update({
      known: { shelf, version: current.version },
      draft: rebaseDraft(shelf, this.state.draft, dirty),
      current: true,
      advice: current.advice,
      phase: phase === 'review' || (dirty.size && !same(known.shelf, shelf)) ? 'review' : 'idle',
    });
  }

  private editable() {
    return this.active() && this.owner.canWrite() && ownerMayChangeShelf(this.state.advice);
  }

  private writable() {
    return this.state.current && this.editable();
  }

  private response(reason?: ShelfIssue, failure?: NativePreferenceFailure) {
    return shelfResponse(this.ambient.now(), reason, failure);
  }

  private waiting(response: ShelfResponseState) {
    return response.retryAt > this.ambient.now();
  }

  edit(next: Partial<ShelfDraft>, dirtyKey: string) {
    const draft = { ...this.state.draft, ...next };
    if (!this.editable() || !choiceAdmitted(draft, this.state.advice, new Set([dirtyKey]), this.state.known.shelf))
      return;
    this.update({
      draft,
      dirty: new Set([...this.state.dirty, dirtyKey]),
      phase: this.state.phase === 'saved' ? 'idle' : this.state.phase,
    });
  }

  editSort(tab: ShelfPreferenceTab, choice: string) {
    const dirtyKey = `sort:${tab}`;
    const draft = { ...this.state.draft, sorts: { ...this.state.draft.sorts, [tab]: choice } };
    if (!this.editable() || !choiceAdmitted(draft, this.state.advice, new Set([dirtyKey]), this.state.known.shelf))
      return;
    this.update({
      draft,
      dirty: new Set([...this.state.dirty, dirtyKey]),
      phase: this.state.phase === 'saved' ? 'idle' : this.state.phase,
    });
  }

  editTypeLayout(scope: string, layout: ShelfDraft['layout'] | undefined) {
    const limits = this.state.advice?.shelfAdvice?.limits;
    if (!this.editable() || !limits || scope === 'all') return;
    if (layout && (scope.length > limits.scopeMaxLength || !new RegExp(limits.scopePattern).test(scope))) return;
    if (!layout && !this.state.draft.layouts[scope]) return;
    const layouts = { ...this.state.draft.layouts };
    delete layouts[scope];
    if (layout) layouts[scope] = layout;
    this.edit({ layouts }, `layout:${scope}`);
  }

  private async send(recovering: boolean) {
    const pending = this.state.pending;
    const generation = this.generation;
    if (
      !pending ||
      !this.active(generation) ||
      !this.owner.canWrite() ||
      this.state.readBusy ||
      this.state.writeBusy ||
      this.waiting(this.state.writeResponse)
    )
      return;
    this.update({ phase: 'saving', writeBusy: true });
    let result: Awaited<ReturnType<ReadingIO['save']>>;
    try {
      result = await withManagedReadDeadline(() => this.io.save(pending.input), undefined, this.ambient.timer);
    } catch (error) {
      result = { ok: false, reason: 'unavailable', failure: shelfTransportFailure(error) };
    }
    if (!this.active(generation) || !this.owner.canWrite()) return;
    if (!result.ok) {
      const uncertain =
        result.reason === 'unavailable' ||
        result.reason === 'preparing' ||
        (recovering && result.reason !== 'conflict');
      const reason = result.reason === 'conflict' ? 'stale_version' : (`write:${result.reason}` as ShelfIssue);
      this.update({
        pending: uncertain ? pending : null,
        comparison: uncertain ? this.state.comparison : pending,
        confirmedWrite: null,
        writeReceipt: null,
        phase: uncertain ? 'uncertain' : result.reason === 'conflict' ? 'conflict' : 'failed',
        writeResponse: this.response(reason, result.failure),
        writeBusy: false,
        current: false,
        advice: result.reason === 'forbidden' ? deniedShelfUpdate(this.state.advice) : this.state.advice,
      });
      return;
    }
    const receipt = result.preferences;
    const requested = pending.input.shelf;
    const written = receipt.shelf ?? {};
    if (!requestedShelfMatches(requested, written) || receipt.version < pending.input.expectedVersion) {
      this.update({
        phase: 'uncertain',
        pending,
        confirmedWrite: null,
        writeReceipt: null,
        current: false,
        writeBusy: false,
        writeResponse: this.response('write:unknown_outcome'),
      });
      return;
    }
    const shelf = receipt.shelf ?? {};
    const shouldRead = recovering || this.owner.version() > receipt.version;
    if (shouldRead) {
      const remainingDirty = this.remainingDirty(pending);
      this.update({
        known: { shelf, version: receipt.version },
        advice: undefined,
        current: false,
        draft: rebaseDraft(shelf, this.state.draft, remainingDirty),
        dirty: remainingDirty,
        pending: null,
        comparison: pending,
        confirmedWrite: pending,
        writeReceipt: { shelf, version: receipt.version },
        phase: 'review',
        writeResponse: this.response(),
        writeBusy: false,
      });
      this.owner.onVersionChange(Math.max(this.owner.version(), receipt.version));
      await this.refreshCurrent(generation);
      return;
    }
    const remainingDirty = this.remainingDirty(pending);
    const changedWhileSaving = remainingDirty.size > 0;
    const draft = rebaseDraft(shelf, this.state.draft, remainingDirty);
    const needsReview =
      changedWhileSaving ||
      (pending.reset && pending.dirty.size > 0) ||
      (remainingDirty.size > 0 && !choiceAdmitted(draft, receipt.advice, remainingDirty, shelf));
    this.update({
      known: { shelf, version: receipt.version },
      advice: receipt.advice,
      current: true,
      draft,
      dirty: remainingDirty,
      pending: null,
      comparison: needsReview ? pending : null,
      confirmedWrite: needsReview ? pending : null,
      writeReceipt: null,
      phase: needsReview ? 'review' : 'saved',
      writeResponse: this.response(),
      writeBusy: false,
    });
    this.owner.onVersionChange(Math.max(this.owner.version(), receipt.version));
  }

  private remainingDirty(pending: Pending) {
    return new Set(
      [...this.state.dirty].filter((key) => {
        if (key.startsWith('layout:')) {
          const scope = key.slice(7);
          return this.state.draft.layouts[scope] !== pending.draft.layouts[scope];
        }
        if (key.startsWith('sort:')) {
          const tab = key.slice(5) as ShelfPreferenceTab;
          return this.state.draft.sorts[tab] !== pending.draft.sorts[tab];
        }
        if (key === 'layout' || key === 'gridSize' || key === 'bookAction')
          return this.state.draft[key] !== pending.draft[key];
        return key === 'columns' && !same(this.state.draft.columns, pending.draft.columns);
      }),
    );
  }

  async submit(reset = false) {
    if (!this.canSubmit()) return;
    if (this.owner.version() > this.state.known.version) {
      this.update({
        phase: 'conflict',
        current: false,
      });
      return;
    }
    const shelf = reset
      ? this.state.known.shelf.recordAudiences
        ? { layouts: null, sorts: null, gridSize: null, bookAction: null, tableColumns: null }
        : null
      : patchFor(this.state.known.shelf, this.state.draft, this.state.dirty);
    if (
      !reset &&
      shelf &&
      Object.keys(shelf).length > 0 &&
      !choiceAdmitted(this.state.draft, this.state.advice, this.state.dirty, this.state.known.shelf)
    ) {
      this.update({ phase: 'failed', writeResponse: this.response('write:invalid') });
      return;
    }
    if (shelf?.layouts) {
      const maxLayouts = this.state.advice?.shelfAdvice?.limits.maxLayouts ?? 0;
      const merged = { ...this.state.known.shelf.layouts, ...shelf.layouts };
      if (
        Object.keys(shelf.layouts).length > maxLayouts ||
        Object.values(merged).filter((value) => value !== null).length > maxLayouts
      ) {
        this.update({ phase: 'failed', writeResponse: this.response('write:invalid') });
        return;
      }
    }
    if (!reset && shelf && !Object.keys(shelf).length) {
      this.update({ phase: 'saved' });
      return;
    }
    const pending: Pending = {
      input: Object.freeze({
        expectedVersion: this.state.known.version,
        shelf: frozenShelfPatch(shelf),
        idempotencyKey: this.ambient.id(),
      }),
      draft: this.state.draft,
      dirty: new Set(this.state.dirty),
      reset,
    };
    this.update({
      pending,
      comparison: null,
      phase: 'saving',
      confirmedWrite: null,
      writeReceipt: null,
    });
    await this.send(false);
  }

  async retry() {
    if (!this.canRetryOriginal()) return;
    await this.send(true);
  }

  async reload() {
    const generation = this.generation;
    if (
      !this.active(generation) ||
      !this.owner.canRead() ||
      this.waiting(this.state.readResponse) ||
      this.state.readBusy ||
      this.state.writeBusy
    )
      return;
    await this.refreshCurrent(generation);
  }

  private async refreshCurrent(generation: number) {
    if (
      !this.active(generation) ||
      !this.owner.canRead() ||
      this.waiting(this.state.readResponse) ||
      this.state.readBusy ||
      this.state.writeBusy
    )
      return;
    this.update({ readBusy: true });
    let page: Awaited<ReturnType<ReadingIO['read']>>;
    try {
      page = await withManagedReadDeadline((signal) => this.io.read(signal), undefined, this.ambient.timer);
    } catch (error) {
      if (this.active(generation) && this.owner.canRead())
        this.update({
          phase: this.state.pending
            ? 'uncertain'
            : this.state.confirmedWrite || this.state.comparison
              ? 'review'
              : 'failed',
          readResponse: this.response('read:unavailable', shelfTransportFailure(error)),
          readBusy: false,
          current: false,
          advice: undefined,
        });
      return;
    }
    if (!this.active(generation) || !this.owner.canRead()) return;
    const read = currentPage(page);
    if (!read.preferences) {
      this.update({
        phase: this.state.pending
          ? 'uncertain'
          : this.state.confirmedWrite || this.state.comparison
            ? 'review'
            : 'failed',
        readResponse: this.response(read.issue ?? 'read:unavailable', read.failure),
        readBusy: false,
        current: false,
        advice: undefined,
      });
      return;
    }
    const current = read.preferences;
    if (current.version < Math.max(this.state.known.version, this.owner.version())) {
      this.update({
        phase: this.state.pending
          ? 'uncertain'
          : this.state.confirmedWrite || this.state.comparison
            ? 'review'
            : 'conflict',
        readResponse: this.response('stale_version'),
        readBusy: false,
        current: false,
        advice: undefined,
      });
      return;
    }
    if (
      this.state.writeReceipt &&
      current.version === this.state.writeReceipt.version &&
      !same(current.shelf ?? {}, this.state.writeReceipt.shelf)
    ) {
      this.update({
        phase: 'review',
        readResponse: this.response('read:inconsistent'),
        readBusy: false,
        current: false,
        advice: undefined,
      });
      return;
    }
    const shelf = current.shelf ?? {};
    const draft = rebaseDraft(shelf, this.state.draft, this.state.dirty);
    this.update({
      known: { shelf, version: current.version },
      advice: current.advice,
      current: true,
      draft,
      phase: this.state.pending
        ? 'uncertain'
        : this.state.confirmedWrite || this.state.comparison
          ? 'review'
          : read.issue
            ? 'failed'
            : this.state.dirty.size
              ? 'review'
              : 'idle',
      readResponse: this.response(read.issue, read.failure),
      readBusy: false,
    });
    this.owner.onVersionChange(Math.max(this.owner.version(), current.version));
  }

  useCurrent() {
    if (
      !this.active() ||
      !this.owner.canRead() ||
      !this.state.current ||
      this.state.pending ||
      (this.state.phase !== 'review' && !this.state.comparison)
    )
      return;
    this.update({
      draft: draftFrom(this.state.known.shelf),
      dirty: new Set(),
      comparison: null,
      confirmedWrite: null,
      writeReceipt: null,
      phase: 'idle',
    });
  }

  keepLocal() {
    if (
      !this.active() ||
      !this.owner.canRead() ||
      !this.state.current ||
      this.state.pending ||
      this.state.readBusy ||
      this.state.writeBusy ||
      (this.state.phase !== 'review' && !this.state.comparison)
    )
      return;
    const acknowledged = this.state.confirmedWrite;
    const dirty = acknowledged ? this.remainingDirty(acknowledged) : this.state.dirty;
    this.update({
      draft: rebaseDraft(this.state.known.shelf, this.state.draft, dirty),
      dirty,
      comparison: null,
      confirmedWrite: null,
      writeReceipt: null,
      phase: 'idle',
    });
  }
}

function layoutName(layout: string) {
  return layout === 'grid'
    ? m.library_layout_grid()
    : layout === 'list'
      ? m.library_layout_list()
      : layout === 'table'
        ? m.library_layout_table()
        : layout;
}

function tabLabel(tab: ShelfPreferenceTab): string {
  switch (tab) {
    case 'in_progress':
      return m.library_state_in_progress();
    case 'planned':
      return m.library_state_planned();
    case 'completed':
      return m.library_state_completed();
    case 'paused':
      return m.library_state_paused();
    case 'dropped':
      return m.library_state_dropped();
    case 'all':
      return m.library_state_all();
  }
}

function sortLabel(field: string, direction: 'asc' | 'desc') {
  if (field === 'title') return direction === 'asc' ? m.rw_collections_title() : m.rw_collections_title_desc();
  if (field === 'rating')
    return `${m.library_score_order()} · ${direction === 'desc' ? m.library_score_highest() : m.library_score_lowest()}`;
  const fieldLabel =
    field === 'last_activity'
      ? m.library_sort_activity()
      : field === 'added'
        ? m.library_sort_created()
        : field === 'finished'
          ? m.library_sort_finished()
          : field.replaceAll('_', ' ');
  return `${fieldLabel} · ${direction === 'desc' ? m.library_sort_newest() : m.library_sort_oldest()}`;
}

function failureText(phase: ShelfState['phase']) {
  return phase === 'conflict'
    ? m.settings_shelf_conflict()
    : phase === 'uncertain'
      ? m.settings_shelf_uncertain()
      : phase === 'review'
        ? m.settings_shelf_review()
        : m.settings_shelf_failed();
}

export function ShelfPreferencesCard({
  active = true,
  initial,
  version,
  csrfToken,
  io,
  onVersionChange,
  readTypes,
}: {
  initial: ReadingPreferences;
  active?: boolean;
  version: number;
  csrfToken: string | null;
  io: ReadingIO;
  onVersionChange: (version: number) => void;
  readTypes?: (cursor?: string) => Promise<ShelfTypesCurrentRead>;
}) {
  const layoutSelectId = useId();
  const gridSizeSelectId = useId();
  const sortSelectId = useId();
  const ambient = useSettingsAmbient();
  const writeCurrent = useSettingsCurrent(csrfToken, !!io);
  const readCurrent = useSettingsReadCurrent(csrfToken, !!io);
  const sessionOwner = useSettingsSessionOwner(csrfToken);
  const canRead = readCurrent();
  const subject = sessionOwner?.subject ?? null;
  const episodeRef = useRef({ subject, csrfToken, io, token: Symbol() });
  if (
    episodeRef.current.subject !== subject ||
    episodeRef.current.csrfToken !== csrfToken ||
    episodeRef.current.io !== io
  )
    episodeRef.current = { subject, csrfToken, io, token: Symbol() };
  const episode = episodeRef.current;
  const ownerRef = useRef({ version, writeCurrent, readCurrent, onVersionChange, token: episode.token });
  ownerRef.current = { version, writeCurrent, readCurrent, onVersionChange, token: episode.token };
  const controller = useMemo(
    () =>
      new ShelfPreferenceDraftRecovery(
        initial,
        io,
        {
          isCurrent: () => ownerRef.current.token === episode.token,
          canRead: () => ownerRef.current.token === episode.token && ownerRef.current.readCurrent(),
          canWrite: () => ownerRef.current.token === episode.token && ownerRef.current.writeCurrent(),
          version: () => ownerRef.current.version,
          onVersionChange: (next) => {
            if (ownerRef.current.token === episode.token) ownerRef.current.onVersionChange(next);
          },
        },
        ambient,
      ),
    [ambient, episode.token, io],
  );
  useEffect(() => {
    controller.activate();
    return () => controller.dispose();
  }, [controller]);
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  useLayoutEffect(() => controller.observe(initial), [controller, initial]);
  const stale =
    active &&
    version > state.known.version &&
    (state.phase === 'idle' || state.phase === 'saved' || state.phase === 'review') &&
    !state.readBusy &&
    !state.writeBusy &&
    state.current &&
    !state.pending;
  const checkOutcome =
    active &&
    !state.readBusy &&
    !state.current &&
    !state.readResponse.reason &&
    !state.writeResponse.failure?.retryAfter &&
    (state.phase === 'conflict' ||
      (state.phase === 'uncertain' &&
        (state.writeResponse.reason === 'write:unknown_outcome' ||
          (state.writeResponse.reason === 'write:unavailable' && state.writeResponse.failure?.status == null))));
  useVisibleRead(version, stale || checkOutcome ? 0 : null, () => void controller.reload());
  const needsNavigationDecision = readCurrent() && controller.needsNavigationDecision();
  useSettingsNavigationDraft(
    'shelf',
    needsNavigationDecision,
    () => readCurrent() && controller.needsNavigationDecision(),
    controller,
  );
  const advice = state.advice;
  const shelfAdvice = advice?.shelfAdvice;
  const ownerMayChange = ownerMayChangeShelf(advice);
  const canEdit = writeCurrent() && ownerMayChange;
  const canWrite = writeCurrent() && controller.canSubmit();
  const writeRetryWaiting = usePreferenceRetry(state.writeResponse.failure, state.writeResponse.retryAt);
  const readRetryWaiting = usePreferenceRetry(state.readResponse.failure, state.readResponse.retryAt);
  const writeRetrySeconds = Math.max(1, Math.ceil((state.writeResponse.retryAt - ambient.now()) / 1000));
  const readRetrySeconds = Math.max(1, Math.ceil((state.readResponse.retryAt - ambient.now()) / 1000));
  const disabled = !canEdit || state.writeBusy || state.readBusy;
  const unavailableColumns = unsupportedShelfColumns(state.known.shelf);
  const unavailableSorts = unsupportedShelfSorts(state.known.shelf);
  const inputId = 'shelf-default-columns';
  const showFailure = ['failed', 'conflict', 'uncertain', 'review'].includes(state.phase);
  const waiting = state.writeBusy || state.readBusy;
  const showRecovery = !shelfAdvice || showFailure;
  const original = state.pending ?? state.comparison;
  const responses: {
    operation: 'write' | 'read';
    response: ShelfResponseState;
    retryWaiting: boolean;
    retrySeconds: number;
    label: string;
  }[] = [
    {
      operation: 'write',
      response: state.writeResponse,
      retryWaiting: writeRetryWaiting,
      retrySeconds: writeRetrySeconds,
      label: m.settings_shelf_write_status(),
    },
    {
      operation: 'read',
      response: state.readResponse,
      retryWaiting: readRetryWaiting,
      retrySeconds: readRetrySeconds,
      label: m.settings_shelf_read_status(),
    },
  ];
  const offeredLayouts = shelfAdvice?.supported.layouts ?? [];
  const offeredActions = shelfAdvice?.supported.bookActions ?? [];
  const bookActions = offeredActions.includes(state.draft.bookAction)
    ? offeredActions
    : [state.draft.bookAction, ...offeredActions];
  const offeredSizes = shelfAdvice?.supported.gridSizes ?? [];
  const offeredSorts = executableSorts(shelfAdvice?.supported);
  const maxLayouts = shelfAdvice?.limits.maxLayouts ?? 0;

  if (!canRead) return null;

  const layoutOptions = (
    offeredLayouts.includes(state.draft.layout) ? offeredLayouts : [state.draft.layout, ...offeredLayouts]
  ).map((layout) => ({
    value: layout,
    label: layoutName(layout),
    disabled: !offeredLayouts.includes(layout),
  }));
  const gridSizeOptions = (
    offeredSizes.includes(state.draft.gridSize) ? offeredSizes : [state.draft.gridSize, ...offeredSizes]
  ).map((size) => ({
    value: size,
    label:
      size === 'small' ? m.library_size_small() : size === 'large' ? m.library_size_large() : m.library_size_medium(),
  }));
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2
            id="settings-shelf-heading"
            tabIndex={-1}
            className="w-fit scroll-mt-20 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          >
            {m.settings_shelf_heading()}
          </h2>
        </ContentSectionTitle>
        <ContentSectionDescription>{m.settings_shelf_text()}</ContentSectionDescription>
      </ContentSectionHeader>
      <ContentSectionBody className="space-y-5">
        {state.current && unavailableColumns.length ? (
          <p className="text-sm text-muted-foreground">
            {m.settings_shelf_columns_unavailable({ columns: unavailableColumns.join(', ') })}
          </p>
        ) : null}
        {state.current
          ? unavailableSorts.map(({ tab, field }) => (
              <p key={tab} className="text-sm text-muted-foreground">
                {m.settings_shelf_order_unavailable({ tab: tabLabel(tab), field })}
              </p>
            ))
          : null}
        {!shelfAdvice ? (
          <>{shelfReadSummary(state.known.shelf)}</>
        ) : (
          <>
            {ownerMayChange ? null : (
              <Alert>
                <AlertTitle>{m.settings_shelf_read_only_title()}</AlertTitle>
                <AlertDescription>{m.settings_shelf_read_only_text()}</AlertDescription>
              </Alert>
            )}
            <fieldset disabled={disabled} className="space-y-4">
              <fieldset className="space-y-1">
                <legend id={`${inputId}-book-action`} className="text-sm font-medium">
                  {m.settings_shelf_book_action()}
                </legend>
                <RadioGroup
                  aria-labelledby={`${inputId}-book-action`}
                  aria-describedby={`${inputId}-book-hint`}
                  value={state.draft.bookAction}
                  disabled={disabled}
                  className="flex flex-wrap gap-x-5 gap-y-0"
                  onValueChange={(value) => {
                    const selected = offeredActions.find((action) => action === value);
                    if (selected) controller.edit({ bookAction: selected }, 'bookAction');
                  }}
                >
                  {bookActions.map((action) => (
                    <FieldLabel key={action} htmlFor={`${inputId}-book-${action}`} className="min-h-11 gap-2.5">
                      <RadioGroupItem
                        id={`${inputId}-book-${action}`}
                        value={action}
                        disabled={!offeredActions.includes(action)}
                      />
                      {bookActionName(action)}
                    </FieldLabel>
                  ))}
                </RadioGroup>
                <p id={`${inputId}-book-hint`} className="text-sm text-muted-foreground">
                  {m.settings_shelf_book_hint()}
                </p>
                {state.current && state.dirty.has('bookAction') ? (
                  <p className="text-sm text-muted-foreground">
                    {m.settings_shelf_saved({ value: bookActionName(state.known.shelf.bookAction ?? 'read') })}
                  </p>
                ) : null}
              </fieldset>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <Field className="gap-1">
                  <FieldLabel id={`${layoutSelectId}-label`} htmlFor={layoutSelectId} className="grid gap-1 text-sm">
                    {m.settings_shelf_layout()}
                    {state.current && state.dirty.has('layout') ? (
                      <span className="text-muted-foreground">
                        {state.known.shelf.layouts?.all
                          ? m.settings_shelf_saved({ value: layoutName(state.known.shelf.layouts.all) })
                          : m.settings_shelf_inherited()}
                      </span>
                    ) : null}
                  </FieldLabel>
                  <Select<string, false>
                    items={layoutOptions}
                    value={state.draft.layout}
                    onValueChange={(value) => {
                      if (value !== null) controller.edit({ layout: value as ShelfDraft['layout'] }, 'layout');
                    }}
                  >
                    <SelectTrigger
                      id={layoutSelectId}
                      aria-labelledby={`${layoutSelectId}-label`}
                      className="max-w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {layoutOptions.map(({ value, label, ...itemProps }) => (
                          <SelectItem key={value ?? ''} value={value} {...itemProps}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field className="gap-1">
                  <FieldLabel
                    id={`${gridSizeSelectId}-label`}
                    htmlFor={gridSizeSelectId}
                    className="grid gap-1 text-sm"
                  >
                    {m.settings_shelf_size()}
                    {state.current && state.dirty.has('gridSize') ? (
                      <span className="text-muted-foreground">
                        {state.known.shelf.gridSize
                          ? m.settings_shelf_saved({
                              value:
                                state.known.shelf.gridSize === 'small'
                                  ? m.library_size_small()
                                  : state.known.shelf.gridSize === 'large'
                                    ? m.library_size_large()
                                    : m.library_size_medium(),
                            })
                          : m.settings_shelf_inherited()}
                      </span>
                    ) : null}
                  </FieldLabel>
                  <Select<string, false>
                    items={gridSizeOptions}
                    value={state.draft.gridSize}
                    onValueChange={(value) => {
                      if (value !== null) controller.edit({ gridSize: value as ShelfDraft['gridSize'] }, 'gridSize');
                    }}
                  >
                    <SelectTrigger
                      id={gridSizeSelectId}
                      aria-labelledby={`${gridSizeSelectId}-label`}
                      className="max-w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {gridSizeOptions.map(({ value, label, ...itemProps }) => (
                          <SelectItem key={value ?? ''} value={value} {...itemProps}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <NativeDisclosure label={m.settings_shelf_advanced()}>
                <fieldset className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <legend className="mb-2 text-sm font-medium">{m.settings_shelf_columns()}</legend>

                  {appColumns.map((column) => (
                    <Field key={column} orientation="horizontal">
                      <Checkbox
                        id={`${inputId}-${column}`}
                        checked={state.draft.columns.includes(column)}
                        disabled={column === 'title'}
                        onCheckedChange={(checked) =>
                          controller.edit(
                            {
                              columns: appColumns.filter(
                                (item) =>
                                  item === 'title' ||
                                  (item === column ? checked === true : state.draft.columns.includes(item)),
                              ),
                            },
                            'columns',
                          )
                        }
                      />
                      <FieldLabel htmlFor={`${inputId}-${column}`}>
                        {column === 'lastActivity' ? m.library_sort_activity() : shelfColumnLabel(column)}
                      </FieldLabel>
                    </Field>
                  ))}
                </fieldset>
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  {tabs.map((tab) => {
                    const current = state.draft.sorts[tab];
                    const sortOptions = [
                      ...(current.startsWith('unsupported:')
                        ? [
                            {
                              value: current,
                              label: m.settings_shelf_unavailable_option({
                                field:
                                  state.known.shelf.sorts?.[tab]?.field === 'rating'
                                    ? `${m.library_score_order()} · ${state.known.shelf.sorts[tab].direction === 'desc' ? m.library_score_highest() : m.library_score_lowest()}`
                                    : current.slice('unsupported:'.length).replaceAll('_', ' '),
                              }),
                              disabled: true,
                            },
                          ]
                        : []),
                      { value: defaultSortChoice, label: m.settings_shelf_order_application_default() },
                      ...offeredSorts.flatMap((field) =>
                        (['desc', 'asc'] as const)
                          .filter((direction) => shelfAdvice.supported.sortDirections.includes(direction))
                          .map((direction) => {
                            const choice = `${field}:${direction}`;
                            return { value: choice, label: sortLabel(field, direction) };
                          }),
                      ),
                    ];
                    return (
                      <Field key={tab} className="gap-1">
                        <FieldLabel
                          id={`${sortSelectId}-${tab}-label`}
                          htmlFor={`${sortSelectId}-${tab}`}
                          className="grid gap-1 text-sm"
                        >
                          {m.settings_shelf_order({ tab: tabLabel(tab) })}
                        </FieldLabel>
                        <Select<string, false>
                          items={sortOptions}
                          value={current}
                          onValueChange={(value) => {
                            if (value !== null) controller.editSort(tab, value);
                          }}
                        >
                          <SelectTrigger
                            id={`${sortSelectId}-${tab}`}
                            aria-labelledby={`${sortSelectId}-${tab}-label`}
                            className="max-w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false}>
                            <SelectGroup>
                              {sortOptions.map(({ value, label, ...itemProps }) => (
                                <SelectItem key={value ?? ''} value={value} {...itemProps}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    );
                  })}
                </div>
              </NativeDisclosure>
            </fieldset>
            <NativeDisclosure label={m.settings_shelf_types_heading()}>
              <ShelfTypeDefaults
                key={JSON.stringify([sessionOwner?.subject, csrfToken, getLocale()])}
                layouts={{ ...state.draft.layouts, ...(state.dirty.has('layout') ? { all: state.draft.layout } : {}) }}
                supportedLayouts={shelfAdvice.supported.layouts}
                layoutLabel={layoutName}
                globalLayout={state.draft.layout}
                savedLayouts={state.known.shelf.layouts ?? {}}
                disabled={disabled}
                subject={sessionOwner?.subject ?? null}
                isCurrent={readCurrent}
                maxLayouts={maxLayouts}
                scopeMaxLength={shelfAdvice.limits.scopeMaxLength}
                onChange={(scope, layout) => controller.editTypeLayout(scope, layout)}
                {...(readTypes ? { readTypes } : {})}
              />
            </NativeDisclosure>
          </>
        )}
        {showRecovery ? (
          <Alert variant={state.phase === 'failed' ? 'destructive' : 'default'}>
            <AlertTitle>
              {shelfAdvice ? failureText(state.phase) : m.settings_shelf_choices_unavailable_title()}
            </AlertTitle>
            <AlertDescription className="space-y-2">
              {!shelfAdvice ? <p>{m.settings_shelf_choices_unavailable_text()}</p> : null}
              {state.phase === 'uncertain' && state.pending ? <p>{m.settings_shelf_uncertain()}</p> : null}
              {state.confirmedWrite && !state.current ? (
                <p>
                  {m.settings_shelf_write_confirmed({
                    version: String(state.writeReceipt?.version ?? state.known.version),
                  })}
                </p>
              ) : null}
              {!state.current && !state.confirmedWrite ? <p>{m.settings_shelf_values_unconfirmed()}</p> : null}
              {responses.map(({ operation, response, retryWaiting, retrySeconds, label }) =>
                retryWaiting ? (
                  <p key={operation} role="status" data-retry-after={response.failure?.retryAfter}>
                    {label} · {m.route_retry_after({ seconds: retrySeconds })}
                  </p>
                ) : null,
              )}
              {original || responses.some(({ response }) => response.reason || response.failure) ? (
                <ResourceDetails label={m.ctx_reader_settings_details()}>
                  {responses.map(({ operation, response, label }) => {
                    if (!response.reason && !response.failure) return null;
                    return (
                      <div key={operation} data-recovery-operation={operation}>
                        <p className="font-mono text-xs" data-recovery-reason={response.reason}>
                          {label}
                          {response.reason ? ` · ${response.reason.replace(':', ' · ').replaceAll('_', ' ')}` : ''}
                        </p>
                        {response.failure?.status !== undefined && response.failure.code !== 'local_timeout' ? (
                          <p className="font-mono text-xs">HTTP {response.failure.status ?? 'unknown'}</p>
                        ) : null}
                        {response.failure?.code ? <p className="font-mono text-xs">{response.failure.code}</p> : null}
                        {response.failure?.requestId ? <SupportReference value={response.failure.requestId} /> : null}
                        {response.failure?.retryAfter ? (
                          <p className="font-mono text-xs" data-retry-after={response.failure.retryAfter}>
                            Retry-After: {response.failure.retryAfter}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                  {original ? (
                    <pre className="overflow-auto rounded bg-muted p-2 text-xs" data-original-shelf-change="true">
                      {JSON.stringify(
                        { expectedVersion: original.input.expectedVersion, shelf: original.input.shelf },
                        null,
                        2,
                      )}
                    </pre>
                  ) : null}
                </ResourceDetails>
              ) : null}
              {state.phase === 'uncertain' && state.pending ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={!controller.canRetryOriginal() || !writeCurrent() || writeRetryWaiting || waiting}
                  onClick={() => void controller.retry()}
                >
                  {m.settings_shelf_retry()}
                </Button>
              ) : null}
              {!state.current || !shelfAdvice || !ownerMayChange ? (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={!canRead || waiting || readRetryWaiting}
                  onClick={() => void controller.reload()}
                >
                  {m.settings_shelf_reload()}
                </Button>
              ) : null}
              {state.current && !state.pending && (state.phase === 'review' || state.comparison) ? (
                <>
                  <Button className="ui-control" type="button" variant="outline" onClick={() => controller.keepLocal()}>
                    {m.settings_shelf_keep_local()}
                  </Button>
                  <Button className="ui-control" type="button" variant="ghost" onClick={() => controller.useCurrent()}>
                    {m.settings_shelf_use_current()}
                  </Button>
                </>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}
        {state.phase === 'saved' ? <p role="status">{m.settings_saved()}</p> : null}
        {shelfAdvice ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              disabled={disabled || writeRetryWaiting || !!state.pending || !controller.hasChanges() || !canWrite}
              onClick={() => void controller.submit()}
            >
              {m.settings_shelf_save()}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="ui-control"
              disabled={disabled || writeRetryWaiting || !!state.pending || !canWrite}
              onClick={() => void controller.submit(true)}
            >
              {m.settings_shelf_reset()}
            </Button>
          </div>
        ) : null}
      </ContentSectionBody>
    </ContentSection>
  );
}
