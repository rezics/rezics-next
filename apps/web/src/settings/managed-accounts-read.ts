import { readNativeWindow } from '@rezics/ui/lib/read-native-window';
import { serverSettingsTimer } from './adapters/ambient';
import { withManagedReadDeadline } from './managed-read-deadline';
import type { SettingsAmbient } from './ports/ambient';
import type { ManagedReaderCurrent } from './managed-session-reader';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { isPlatformClosedError } from './ports/vocabulary';
import { preferenceRetryDeadline } from './preference-failure-retry';
import type { SettingsContentFailureReader } from './ports/content';

const id = v.pipe(v.string(), v.uuid());
const text = v.nullable(v.string());
const cursor = v.nullable(v.pipe(v.string(), v.maxLength(4096)));
const identity = v.strictObject({ id, kind: v.picklist(['actor', 'organization']), handle: text, displayName: text });
export const managedNavigationSchema = v.strictObject({ state: v.picklist(['admitted', 'unavailable', 'concealed']) });
const organization = v.strictObject({
  account: identity,
  role: v.picklist(['owner', 'member']),
  navigation: managedNavigationSchema,
});
const responsibility = v.strictObject({
  reservationId: id,
  accountId: id,
  account: v.nullable(identity),
  state: v.picklist(['current', 'reconciling']),
  navigation: managedNavigationSchema,
});
// Native authority: access/account-management.ts managedAccountsSchema, 20 scanned entries per feed.
const schema = v.strictObject({
  account: identity,
  viewer: v.strictObject({ state: v.literal('current'), account: identity }),
  organizations: v.strictObject({
    state: v.picklist(['ready', 'preparing']),
    items: v.pipe(v.array(organization), v.maxLength(20)),
    next: cursor,
  }),
  responsibilities: v.strictObject({ items: v.pipe(v.array(responsibility), v.maxLength(20)), next: cursor }),
});
export type ManagedAccountsPage = v.InferOutput<typeof schema>;
export type ManagedIdentity = ManagedAccountsPage['account'];
export type ManagedAccountsCursors = { organizationsCursor?: string; operatorsCursor?: string };
export type ManagedAccountsFailure = {
  ok: false;
  kind: 'denied' | 'unavailable';
  status: number | null;
  code: string | null;
  retryAfter?: string;
  retryable?: boolean;
  requestId?: string;
};
export type ManagedAccountsResult = { ok: true; page: ManagedAccountsPage } | ManagedAccountsFailure;
export type ManagedAccountsIO = (
  cursors: ManagedAccountsCursors,
  signal?: AbortSignal,
) => Promise<ManagedAccountsResult>;
export type ManagedFeed = 'organizations' | 'responsibilities';

export function parseManagedAccountsCursors(value: unknown): ManagedAccountsCursors {
  const parsed = v.parse(
    v.strictObject({
      organizationsCursor: v.optional(v.pipe(v.string(), v.maxLength(4096))),
      operatorsCursor: v.optional(v.pipe(v.string(), v.maxLength(4096))),
    }),
    value,
  );
  return {
    ...(parsed.organizationsCursor === undefined ? {} : { organizationsCursor: parsed.organizationsCursor }),
    ...(parsed.operatorsCursor === undefined ? {} : { operatorsCursor: parsed.operatorsCursor }),
  };
}

export function managedAccountsFailure(
  status: number | null,
  body?: unknown,
  headers?: HeadersInit,
): ManagedAccountsFailure {
  const code = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : null;
  const retryAfter = new Headers(headers).get('retry-after');
  const retryable =
    body && typeof body === 'object' && 'retryable' in body && typeof body.retryable === 'boolean'
      ? body.retryable
      : undefined;
  const requestId =
    body && typeof body === 'object' && 'request_id' in body && typeof body.request_id === 'string'
      ? body.request_id
      : undefined;
  return {
    ok: false,
    kind: status !== null && [401, 403, 404, 410].includes(status) ? 'denied' : 'unavailable',
    status,
    code,
    ...(retryAfter ? { retryAfter } : {}),
    ...(retryable === undefined ? {} : { retryable }),
    ...(requestId ? { requestId } : {}),
  };
}
export function managedAccountsException(
  error: unknown,
  mediaFailure: SettingsContentFailureReader,
): ManagedAccountsFailure {
  if (isPlatformClosedError(error)) return managedAccountsFailure(error.status, error.problem);
  const failure = mediaFailure(error);
  if (failure) return managedAccountsFailure(failure.status, failure.problem, failure.headers);
  return managedAccountsFailure(null);
}

/** The existing server transport keeps credentials private; no target/operated identity is accepted. */
export async function loadManagedAccounts(
  client: KernelClient,
  authorization: string,
  viewerId: string,
  cursors: ManagedAccountsCursors,
  signal?: AbortSignal,
  mediaFailure: SettingsContentFailureReader = () => undefined,
): Promise<ManagedAccountsResult> {
  let feed: ManagedFeed | undefined =
    cursors.organizationsCursor !== undefined
      ? 'organizations'
      : cursors.operatorsCursor !== undefined
        ? 'responsibilities'
        : undefined;
  let wait = false;
  async function read(position: string | undefined, signal: AbortSignal): Promise<ManagedAccountsResult> {
    const result = await client.me.managedAccounts.get({
      query:
        position === undefined
          ? cursors
          : {
              ...cursors,
              ...(feed === 'organizations' ? { organizationsCursor: position } : { operatorsCursor: position }),
            },
      headers: { authorization, 'cache-control': 'no-store' },
      fetch: { cache: 'no-store', signal },
    });
    wait = new Headers(result.headers).has('retry-after') || result.status !== 200;
    if (result.error) return managedAccountsFailure(result.status, result.error.value, result.headers);
    const parsed = v.safeParse(schema, result.data);
    if (!parsed.success) return managedAccountsFailure(result.status, undefined, result.headers);
    const page = parsed.output;
    if (
      page.account.id !== viewerId ||
      page.account.kind !== 'actor' ||
      page.viewer.account.id !== viewerId ||
      page.viewer.account.kind !== 'actor'
    )
      return { ...managedAccountsFailure(result.status, undefined, result.headers), kind: 'denied' };
    if (
      page.organizations.items.some((item) => item.account.kind !== 'organization') ||
      page.responsibilities.items.some((item) => item.account && item.account.id !== item.accountId)
    )
      return managedAccountsFailure(result.status, undefined, result.headers);
    return { ok: true, page };
  }

  try {
    // Only the moving feed advances. The initial visit uses one shared read budget.
    return await withManagedReadDeadline(
      (active) =>
        readNativeWindow(
          cursors.organizationsCursor ?? cursors.operatorsCursor,
          active,
          (position) => read(position, active),
          (result) => {
            if (!result.ok || wait) return null;
            const { organizations } = result.page;
            feed ??=
              organizations.state === 'ready' && !organizations.items.length && organizations.next
                ? 'organizations'
                : 'responsibilities';
            if (feed === 'organizations' && organizations.state !== 'ready') return null;
            const { items, next } = result.page[feed];
            return { empty: items.length === 0, next };
          },
        ),
      signal,
      serverSettingsTimer(),
    );
  } catch (error) {
    return managedAccountsException(error, mediaFailure);
  }
}

/** Keep the settings route, locale and query context; inventory links never import the detail surface. */
export function managedAccountHref(settingsHref: string, accountId: string): string {
  const url = new URL(settingsHref, 'https://rezics.local');
  url.searchParams.set('managedAccount', accountId);
  url.hash = 'account';
  return `${url.pathname}${url.search}${url.hash}`;
}

type Navigation = { self: string; organizations: string[]; responsibilities: string[] };
function navigation(page: ManagedAccountsPage): Navigation {
  return {
    self: page.viewer.account.id,
    organizations: pageItems(page.organizations.items, (item) => item.account.id)
      .filter((item) => item.navigation.state === 'admitted')
      .map((item) => item.account.id),
    responsibilities: pageItems(page.responsibilities.items, (item) => item.reservationId)
      .filter((item) => item.account && item.navigation.state === 'admitted')
      .map((item) => item.reservationId),
  };
}

type Feed<T> = {
  items: T[];
  next: string | null;
  busy: boolean;
  failure: ManagedAccountsFailure | null;
  restartable: boolean;
  previous?: boolean;
  position?: { page: number; from: number };
  failedRequest?: ManagedAccountsCursors;
  retryAt?: number;
};
export type ManagedAccountsSnapshot = {
  account: ManagedIdentity | null;
  navigation?: Navigation | undefined;
  loading: boolean;
  failure: ManagedAccountsFailure | null;
  /** Longest response-time deadline for the directory endpoint, shared by both feeds and refresh. */
  retryAt?: number;
  organizations: Feed<ManagedAccountsPage['organizations']['items'][number]> & { state: 'ready' | 'preparing' };
  responsibilities: Feed<ManagedAccountsPage['responsibilities']['items'][number]>;
};
function empty(): ManagedAccountsSnapshot {
  return {
    account: null,
    loading: false,
    failure: null,
    organizations: { state: 'ready', items: [], next: null, busy: false, failure: null, restartable: false },
    responsibilities: { items: [], next: null, busy: false, failure: null, restartable: false },
  };
}
/** Native pages scan at most 20 entries. The first occurrence of an identity wins within that page. */
function pageItems<T>(items: T[], key: (item: T) => string): T[] {
  const unique = new Map<string, T>();
  for (const item of items.slice(0, 20)) {
    const identity = key(item);
    if (!unique.has(identity)) unique.set(identity, item);
  }
  return [...unique.values()];
}

type Coordinate = { cursor: string | null; prior: (string | null)[]; page: number };
const firstCoordinate = (): Coordinate => ({ cursor: null, prior: [], page: 1 });

/** One initial page and one request per explicit feed action. Sibling payloads never advance each other's cursor. */
export class ManagedAccountsInventory {
  private value = empty();
  private epoch = 0;
  private observation = 0;
  private coordinates = { organizations: firstCoordinate(), responsibilities: firstCoordinate() };
  private failed: Partial<Record<ManagedFeed, Coordinate>> = {};
  private resetCoordinates() {
    this.coordinates = { organizations: firstCoordinate(), responsibilities: firstCoordinate() };
    this.failed = {};
  }
  private disposed = false;
  private readonly lifetime = new AbortController();
  private loadingEpoch = -1;
  private listeners = new Set<() => void>();
  constructor(
    private readonly viewerId: string,
    private readonly read: ManagedAccountsIO,
    private readonly ambient: SettingsAmbient,
    private readonly current: ManagedReaderCurrent = () => true,
  ) {}
  private now = () => this.ambient.now();
  snapshot = () => {
    this.live();
    return this.value;
  };
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(value: ManagedAccountsSnapshot) {
    this.value = value;
    for (const listener of this.listeners) listener();
  }
  dispose = () => {
    if (this.disposed) return;
    this.disposed = true;
    this.lifetime.abort();
    this.resetCoordinates();
    this.epoch++;
    this.publish(empty());
  };
  private live() {
    if (!this.disposed && !this.current()) this.dispose();
    return !this.disposed;
  }
  private async request(cursors: ManagedAccountsCursors): Promise<ManagedAccountsResult> {
    try {
      if (!this.live()) return managedAccountsFailure(null);
      const result = await withManagedReadDeadline(
        (signal) => this.read(cursors, signal),
        this.lifetime.signal,
        this.ambient.timer,
      );
      if (result.ok && (result.page.account.id !== this.viewerId || result.page.account.kind !== 'actor'))
        return { ok: false, kind: 'denied', status: null, code: null };
      return result;
    } catch (error) {
      // The Settings server adapter projects Content failures before this typed result port.
      // Preserve the native platform-closed envelope here; unexpected transport faults stay unavailable.
      return isPlatformClosedError(error)
        ? managedAccountsFailure(error.status, error.problem)
        : managedAccountsFailure(null);
    }
  }
  private deny(failure: ManagedAccountsFailure) {
    this.epoch++;
    this.resetCoordinates();
    this.publish({ ...empty(), failure, retryAt: this.responseDeadline(failure) });
  }
  private responseDeadline(failure: ManagedAccountsFailure) {
    // Observe each response once. An already admitted sibling cannot shorten an outstanding wait.
    return Math.max(this.value.retryAt ?? 0, preferenceRetryDeadline(failure.retryAfter, this.now()));
  }
  async load() {
    if (!this.live()) return;
    if (this.now() < (this.value.retryAt ?? 0)) return;
    if (this.value.loading && this.loadingEpoch === this.epoch) return;
    const epoch = ++this.epoch;
    this.loadingEpoch = epoch;
    this.publish({
      ...this.value,
      loading: true,
      navigation: undefined,
      failure: null,
      organizations: { ...this.value.organizations, busy: false },
      responsibilities: { ...this.value.responsibilities, busy: false },
    });
    const result = await this.request({});
    if (!this.live() || epoch !== this.epoch) return;
    if (!result.ok) {
      if (result.kind === 'denied') this.deny(result);
      else this.publish({ ...this.value, loading: false, failure: result, retryAt: this.responseDeadline(result) });
      return;
    }
    const { page } = result;
    this.resetCoordinates();
    this.publish({
      account: page.account,
      navigation: navigation(page),
      loading: false,
      failure: null,
      retryAt: this.value.retryAt ?? 0,
      organizations: {
        ...page.organizations,
        items:
          page.organizations.state === 'preparing'
            ? []
            : pageItems(page.organizations.items, (item) => item.account.id),
        busy: false,
        failure: null,
        restartable: false,
      },
      responsibilities: {
        ...page.responsibilities,
        items: pageItems(page.responsibilities.items, (item) => item.reservationId),
        busy: false,
        failure: null,
        restartable: false,
      },
    });
  }
  async more(feed: ManagedFeed) {
    return this.readFeed(feed, 'next');
  }
  async previous(feed: ManagedFeed, page?: number) {
    return this.readFeed(feed, 'previous', page);
  }
  async firstPage(feed: ManagedFeed) {
    return this.readFeed(feed, 'first');
  }
  private async readFeed(feed: ManagedFeed, movement: 'next' | 'previous' | 'first', page?: number) {
    if (!this.live()) return;
    const before = this.value;
    if (!before.account || before.loading || before[feed].busy) return;
    if (this.now() < (before.retryAt ?? 0)) return;
    const preparing = feed === 'organizations' && before.organizations.state === 'preparing';
    const position = this.coordinates[feed];
    let target: Coordinate;
    if (movement === 'first') {
      if (!before[feed].restartable) return;
      target = firstCoordinate();
    } else if (movement === 'previous') {
      const destination = page ?? position.page - 1;
      const index = position.prior.length - (position.page - destination);
      if (!Number.isSafeInteger(index) || index < 0 || index >= position.prior.length) return;
      target = { cursor: position.prior[index]!, prior: position.prior.slice(0, index), page: destination };
    } else if (this.failed[feed]) {
      // Retry repeats the complete failed movement, even a cursor-free First or Previous.
      target = this.failed[feed];
    } else if (preparing) {
      target = position;
    } else {
      if (before[feed].next === null) return;
      target = {
        cursor: before[feed].next,
        prior: [...position.prior, position.cursor].slice(-8),
        page: position.page + 1,
      };
    }
    const cursors: ManagedAccountsCursors =
      target.cursor === null
        ? {}
        : feed === 'organizations'
          ? { organizationsCursor: target.cursor }
          : { operatorsCursor: target.cursor };
    const epoch = this.epoch;
    const observation = ++this.observation;
    this.publish({ ...before, navigation: undefined, [feed]: { ...before[feed], busy: true } });
    const result = await this.request(cursors);
    if (!this.live() || epoch !== this.epoch) return;
    if (!result.ok) {
      if (result.kind === 'denied') this.deny(result);
      else {
        this.failed[feed] = target;
        const retryAt = this.responseDeadline(result);
        this.publish({
          ...this.value,
          retryAt,
          [feed]: {
            ...this.value[feed],
            busy: false,
            failure: result,
            failedRequest: cursors,
            retryAt,
            restartable:
              before[feed].restartable ||
              (!preparing && target.cursor !== null && (result.status === 400 || result.status === 409)),
          },
        });
      }
      return;
    }
    this.coordinates[feed] = target;
    delete this.failed[feed];
    const current = {
      ...this.value,
      ...(observation === this.observation
        ? { account: result.page.account, navigation: navigation(result.page) }
        : {}),
    };
    const movementState = {
      previous: target.prior.length > 0,
      restartable: target.cursor !== null,
      position: { page: target.page, from: target.page - target.prior.length },
    };
    if (feed === 'organizations') {
      const next = result.page.organizations;
      this.publish({
        ...current,
        organizations: {
          ...next,
          items: next.state === 'preparing' ? [] : pageItems(next.items, (item) => item.account.id),
          busy: false,
          failure: null,
          ...movementState,
        },
      });
    } else {
      const next = result.page.responsibilities;
      this.publish({
        ...current,
        responsibilities: {
          ...next,
          items: pageItems(next.items, (item) => item.reservationId),
          busy: false,
          failure: null,
          ...movementState,
        },
      });
    }
  }
}
