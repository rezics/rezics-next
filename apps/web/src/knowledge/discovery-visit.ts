import {
  firstCursorPage,
  rememberCursor,
  seenCursor,
  type CursorHistory,
  type CursorPage,
} from '../search/visited-pages';
import { knowledgeId, type KnowledgePublicDocument } from './public-read';
import type { KnowledgeDiscoveryPage, KnowledgeDiscoveryRead, KnowledgeDiscoveryRequest } from './discovery';
import { isPlatformClosedError } from '../kernel/platform-closed';

export const KNOWLEDGE_DISCOVERY_RETURN_MAXIMUM = 2048;
const locales = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'fr', 'de', 'es'] as const;
const subjectVisit = new RegExp(
  `^/(${locales.join('|')})/subjects/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/`,
);

export type KnowledgeDiscoveryBinding = Readonly<{
  subjectId: string;
  locale: string;
  visitHref: string;
  sessionRevision: number;
}>;
export type KnowledgeDiscoverySnapshot = Readonly<{
  state: 'preparing' | 'ready' | 'denied' | 'unavailable' | 'restart' | 'retired';
  status?: number;
  cursor: string | null;
  page?: KnowledgeDiscoveryPage;
  positions?: readonly CursorPage[];
  /** A null frontier requests a fresh first page after expiry. */
  frontier?: string | null;
  retryAt?: number;
  busy: boolean;
}>;
export type KnowledgeDiscoveryReader = (request: KnowledgeDiscoveryRequest) => Promise<KnowledgeDiscoveryRead>;

/** Keep a validated Subject visit on navigation only. Copied citations stay independent of the visit. */
export function knowledgeVisitHref(href: string, returnTo: string | undefined): string {
  if (!returnTo) return href;
  const url = new URL(href, 'https://rezics.invalid');
  url.searchParams.set('returnTo', returnTo);
  return `${url.pathname}${url.search}`;
}

function privateLocator(value: string): boolean {
  return /\/knowledge\/notebooks\//.test(value) || /[?&#](?:credential|authorization|token)=/i.test(value);
}

export function knowledgeDiscoveryVisit(
  value: unknown,
  locale: string,
  publication?: Pick<KnowledgePublicDocument, 'subjectId' | 'subjectIds'>,
): { href: string; subjectId: string } | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > KNOWLEDGE_DISCOVERY_RETURN_MAXIMUM) return null;
  if (value.includes('\\') || value.includes('//') || privateLocator(value)) return null;
  let url: URL;
  try {
    url = new URL(value, 'https://rezics.invalid');
  } catch {
    return null;
  }
  if (url.origin !== 'https://rezics.invalid' || url.username || url.password) return null;
  const match = subjectVisit.exec(url.pathname);
  if (!match || match[1] !== locale || !match[2]) return null;
  if (publication && publication.subjectId !== match[2] && !publication.subjectIds.includes(match[2])) return null;
  const search = [...url.searchParams.keys()];
  if (new Set(search).size !== search.length) return null;
  if (search.some((key) => /^(authorization|credential|token|access_token)$/i.test(key))) return null;
  return { href: `${url.pathname}${url.search}${url.hash}`, subjectId: match[2] };
}

/** Same-origin Subject visit path for the current locale, before the published document's subject is known. */
export function parseKnowledgeDiscoveryReturnPath(value: unknown, locale: string): string | null {
  return knowledgeDiscoveryVisit(value, locale)?.href ?? null;
}

/**
 * Same-origin Subject visit only. Credentials, private notebook paths and foreign hosts stay out of
 * the public reader address.
 */
export function parseKnowledgeDiscoveryReturn(value: unknown, locale: string, subjectId: string): string | null {
  const parsed = knowledgeDiscoveryVisit(value, locale);
  const id = knowledgeId(subjectId);
  return parsed && id && parsed.subjectId === id ? parsed.href : null;
}

export function canRestartKnowledgeDiscovery(snapshot: KnowledgeDiscoverySnapshot) {
  return (
    snapshot.state === 'restart' ||
    snapshot.state === 'ready' ||
    (snapshot.state === 'unavailable' && snapshot.cursor !== null)
  );
}

function preparing(cursor: string | null): KnowledgeDiscoverySnapshot {
  return { state: 'preparing', cursor, busy: true };
}

/** One replacing page. Late work from a retired generation cannot restore rows or a previous cursor. */
export class KnowledgeDiscoveryReading {
  private snapshot: KnowledgeDiscoverySnapshot = preparing(null);
  private listeners = new Set<() => void>();
  private sequence = 0;
  private history: CursorHistory | undefined;
  private renewed = false;
  private retired = false;
  constructor(
    private read: KnowledgeDiscoveryReader,
    private binding: KnowledgeDiscoveryBinding,
    private current = () => true,
  ) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(snapshot: KnowledgeDiscoverySnapshot) {
    this.snapshot = snapshot;
    for (const listener of [...this.listeners]) listener();
  }
  private live(sequence: number) {
    return !this.retired && this.current() && this.sequence === sequence;
  }
  async open(
    cursor: string | null,
    positions: readonly CursorPage[] = firstCursorPage(cursor ?? undefined),
    advancing = false,
  ) {
    if (this.retired || !this.current()) return;
    const sequence = ++this.sequence;
    if (!advancing) this.renewed = false;
    if (!advancing || !cursor) this.history = undefined;
    if (cursor) this.history = rememberCursor(this.history, cursor);
    this.publish(advancing ? { ...this.snapshot, busy: true } : { ...preparing(cursor), positions });
    let result: KnowledgeDiscoveryRead;
    try {
      result = await this.read({
        subjectId: this.binding.subjectId,
        cursor,
        locale: this.binding.locale,
      });
    } catch (error) {
      if (isPlatformClosedError(error)) throw error;
      if (this.live(sequence)) this.publish({ state: 'unavailable', status: 503, cursor, positions, busy: false });
      return;
    }
    if (!this.live(sequence)) return;
    const wait = result.retryAt === undefined ? {} : { retryAt: result.retryAt };
    const offered = result.state === 'preparing' ? result.next : result.state === 'ready' ? result.page.next : null;
    if (offered && (seenCursor(this.history, offered) || positions.some((page) => page.cursor === offered))) {
      this.publish({ state: 'restart', cursor, ...wait, busy: false });
      return;
    }
    if (result.state === 'ready') {
      this.publish({ state: 'ready', cursor, positions, page: result.page, ...wait, busy: false });
      return;
    }
    if (result.state === 'preparing') {
      this.publish({ state: 'preparing', cursor, positions, frontier: result.next, ...wait, busy: false });
      return;
    }
    if (result.state === 'restart' && !this.renewed && !positions.at(-1)?.cursor) {
      this.renewed = true;
      this.publish({ state: 'preparing', cursor, positions, frontier: null, ...wait, busy: false });
      return;
    }
    this.publish({
      state: result.state,
      status: result.status,
      ...(result.state === 'unavailable' ? { positions } : {}),
      ...wait,
      cursor,
      busy: false,
    });
  }
  /** A restored Subject must not reuse rows or a frontier from before the departure. */
  requireRestart() {
    if (this.retired) return;
    const page = this.snapshot;
    const wait = page.retryAt === undefined ? {} : { retryAt: page.retryAt };
    const firstPage =
      page.state === 'ready' &&
      !page.busy &&
      !page.positions?.at(-1)?.cursor &&
      (!!page.page?.documents.length || !page.page?.next);
    this.sequence++;
    this.history = undefined;
    this.publish({ state: 'restart', cursor: null, ...wait, busy: false });
    if (!firstPage) return;
    const retired = this.snapshot;
    return () => {
      if (this.snapshot !== retired || this.retired || !this.current()) return;
      this.renewed = true;
      this.publish({
        state: 'preparing',
        cursor: null,
        positions: firstCursorPage(),
        frontier: null,
        ...wait,
        busy: false,
      });
    };
  }
  /** Every action closes over its rendered snapshot so a replaced reading cannot be driven late. */
  actions(snapshot: KnowledgeDiscoverySnapshot) {
    const current = () =>
      !this.retired &&
      this.current() &&
      this.snapshot === snapshot &&
      !snapshot.busy &&
      (snapshot.retryAt ?? 0) <= Date.now();
    return {
      turnPage: (positions: CursorPage[]) => {
        if (current() && snapshot.state === 'ready') void this.open(positions.at(-1)?.cursor ?? null, positions);
      },
      // Stay at this rank until it yields a contribution or a terminal result.
      advance: () => {
        if (!current()) return;
        if (snapshot.state === 'preparing' && snapshot.frontier !== undefined)
          void this.open(snapshot.frontier, snapshot.positions, true);
        else if (snapshot.state === 'ready' && !snapshot.page?.documents.length && snapshot.page?.next)
          void this.open(snapshot.page.next, snapshot.positions, true);
      },
      retry: () => {
        if (current() && (snapshot.state === 'denied' || snapshot.state === 'unavailable'))
          void this.open(snapshot.cursor, snapshot.positions);
      },
      restart: () => {
        if (current() && canRestartKnowledgeDiscovery(snapshot)) void this.open(null);
      },
    };
  }
  retire() {
    this.retired = true;
    this.sequence += 1;
    this.publish({ state: 'retired', cursor: null, busy: false });
    this.listeners.clear();
    this.read = async () => ({ state: 'unavailable', status: 503 });
  }
}

export function knowledgeDiscoverySearch(search: Record<string, unknown>): { returnTo?: string } {
  if (!('returnTo' in search) || search.returnTo === undefined || search.returnTo === '') return {};
  return typeof search.returnTo === 'string' && search.returnTo.length <= KNOWLEDGE_DISCOVERY_RETURN_MAXIMUM
    ? { returnTo: search.returnTo }
    : {};
}
