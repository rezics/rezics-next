import type { SparseTurn } from '../../search/use-sparse-navigation';
import type { ShelfSort } from './shelf-params';
import type { PersonalLibraryAddress } from './personal-library-server';

export type ShelfPosition = string | number | null;
type Movement = { position: ShelfPosition; kind: 'next' | 'previous' | 'first' | 'page' | 'skip'; focus: boolean };
export function entriesWindowSource({ cursor: _, page: _page, ...source }: PersonalLibraryAddress) {
  return JSON.stringify(source);
}

/** Coordinates only. The current reader remains the sole page and admission owner. */
export class EntriesWindowNavigation {
  private client: object | undefined;
  private identity = '';
  private source = '';
  private predecessors: ShelfPosition[] = [];
  private ordinal: number | undefined;
  private current: ShelfPosition = null;
  private admitted = false;
  pending: Movement | undefined;
  private focusTarget: ShelfPosition | undefined;
  private advancing: object | undefined;
  sparse: SparseTurn<string | number> = {};

  attach(client: object) {
    if (this.client !== client) this.leave();
    this.client = client;
  }
  leave() {
    this.identity = '';
    this.source = '';
    this.predecessors = [];
    this.current = null;
    this.ordinal = undefined;
    this.admitted = false;
    this.advancing = undefined;
    this.sparse = {};
    this.pending = undefined;
    this.focusTarget = undefined;
  }
  bind(identity: string, address: PersonalLibraryAddress) {
    const source = entriesWindowSource(address);
    if (identity !== this.identity || source !== this.source) {
      this.leave();
      this.identity = identity;
      this.source = source;
    }
  }
  get number() {
    return this.ordinal;
  }
  get visited() {
    return this.predecessors;
  }
  get previous(): ShelfPosition | undefined {
    return this.predecessors.at(-1);
  }
  /** Only the initial visit or a forward move can pass over a page. A refresh keeps the chosen address. */
  follows(position: ShelfPosition, read: object) {
    if (this.pending)
      return this.pending.position === position && (this.pending.kind === 'skip' || this.pending.kind === 'next');
    return this.admitted ? this.current === position && this.advancing === read : position === null;
  }
  stopFollowing() {
    if (!this.advancing) return false;
    this.advancing = undefined;
    return true;
  }
  stage(kind: Movement['kind'], position: ShelfPosition, focus: boolean) {
    if (this.pending) return false;
    if (kind !== 'skip') this.sparse = {};
    this.advancing = undefined;
    this.pending = { kind, position, focus };
    return true;
  }
  cancelFocus() {
    this.focusTarget = undefined;
    if (this.pending) this.pending.focus = false;
  }
  failed() {
    this.cancelFocus();
  }
  admit(position: ShelfPosition, reset: boolean, advancing?: object) {
    this.advancing = advancing;
    const target = reset ? null : position;
    const pending = this.pending;
    if (reset) {
      this.predecessors = [];
      this.ordinal = 1;
      this.pending = undefined;
    } else if (pending?.position === position) {
      if (pending.kind === 'next' && this.admitted) this.predecessors = [...this.predecessors, this.current].slice(-8);
      if (pending.kind === 'previous') {
        const index = this.predecessors.lastIndexOf(position);
        this.ordinal = this.ordinal && index >= 0 ? this.ordinal - this.predecessors.length + index : undefined;
        this.predecessors = index < 0 ? [] : this.predecessors.slice(0, index);
      }
      if (pending.kind === 'first' || pending.kind === 'page') this.predecessors = [];
      if (this.ordinal && pending.kind === 'next') this.ordinal++;
      this.focusTarget = pending.focus ? target : undefined;
      this.pending = undefined;
    } else if (!this.admitted || this.current !== target) {
      this.ordinal = undefined;
      // Fresh addresses and browser history never invent predecessors.
      this.predecessors = [];
      this.pending = undefined;
      this.focusTarget = undefined;
    }
    if (target === null) this.ordinal = 1;
    else if (typeof target === 'number') this.ordinal = target;
    this.current = target;
    this.admitted = true;
  }
  takeFocus(position: ShelfPosition) {
    const focus = this.focusTarget === position;
    this.focusTarget = undefined;
    return focus;
  }
}

export type EntriesWindowControls = {
  href: (position: ShelfPosition) => string;
  previous: ShelfPosition | undefined;
  visited?: readonly ShelfPosition[];
  number?: number | undefined;
  first: boolean;
  busy: boolean;
  finding?: boolean;
  cycle?: boolean;
  move: (kind: Exclude<Movement['kind'], 'skip'>, position: ShelfPosition, keyboard: boolean) => void;
};

/** Edit only the page coordinate; unknown query parameters and the hash keep their address meaning. */
export function entriesWindowHref(href: string, cursor: ShelfPosition, sort?: ShelfSort) {
  const hashAt = href.indexOf('#');
  const hash = hashAt < 0 ? '' : href.slice(hashAt);
  const address = hashAt < 0 ? href : href.slice(0, hashAt);
  const queryAt = address.indexOf('?');
  const path = queryAt < 0 ? address : address.slice(0, queryAt);
  const parts =
    queryAt < 0
      ? []
      : address
          .slice(queryAt + 1)
          .split('&')
          .filter((part) => !new URLSearchParams(part).has('cursor') && !new URLSearchParams(part).has('page'));
  // Pin inherited preferences, including on opaque links. Do not re-encode unrelated query bytes.
  if (sort) {
    const params = new URLSearchParams(parts.join('&'));
    if (!params.has('orderBy')) parts.push('orderBy=' + sort.orderBy);
    if (!params.has('direction')) parts.push('direction=' + sort.direction);
  }
  if (typeof cursor === 'number') {
    if (cursor > 1) parts.push(`page=${cursor}`);
  } else if (cursor !== null) parts.push(`cursor=${encodeURIComponent(cursor)}`);
  return path + (parts.length ? `?${parts.join('&')}` : '') + hash;
}
