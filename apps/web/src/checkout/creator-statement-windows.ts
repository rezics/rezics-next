import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
import {
  sameStatementsAddress,
  type CreatorStatementData,
  type CreatorStatementsAddress,
  type CreatorStatementsData,
} from './creator-statement-admission';

export const CREATOR_STATEMENT_PREDECESSOR_LIMIT = 8;
type Position = string | null;
type Path = { current: Position; trail: PageTrail };
type LinePath = Path & { statementId: string };
type Page = CreatorStatementsData | CreatorStatementData | { kind: 'preparing' };
type Movement =
  | 'list-next'
  | 'list-previous'
  | 'list-restart'
  | 'list-restore'
  | 'line-next'
  | 'line-previous'
  | 'line-restart'
  | 'line-restore'
  | 'open'
  | 'return';
type Pending = {
  movement: Movement;
  source: CreatorStatementsAddress;
  target: CreatorStatementsAddress;
  focus: boolean;
};
type Candidate = { targetId: string; cancel(): void };

function initialPath(current: Position): Path {
  return { current, trail: startTrail(current ?? undefined) };
}

function moved(path: Path, current: Position, movement: PageMove): Path {
  return {
    current,
    trail: advanceTrail(
      path.trail,
      path.current ?? undefined,
      current ?? undefined,
      movement,
      CREATOR_STATEMENT_PREDECESSOR_LIMIT,
    ),
  };
}

function pageReady(page: Page, address: CreatorStatementsAddress) {
  if (address.kind === 'list') return page.kind === 'ready' && 'payoutStatements' in page;
  return page.kind === 'ready' && 'statement' in page && page.statement.id === address.id;
}

function linesReady(page: Page, address: CreatorStatementsAddress) {
  return (
    address.kind === 'detail' &&
    page.kind === 'ready' &&
    'statement' in page &&
    page.statement.id === address.id &&
    page.lines.kind === 'ready'
  );
}

function encodeAddress(address: CreatorStatementsAddress) {
  return JSON.stringify(address);
}

function parseAddress(href: string, locale: string): CreatorStatementsAddress | null {
  const url = new URL(href, window.location.href);
  const search = url.searchParams;
  const cursor = search.get('cursor') || null;
  const from = search.get('from') || null;
  const root = `/${locale}/creator/statements`;
  if (url.pathname === root || url.pathname === '/creator/statements') return { kind: 'list', locale, cursor };
  const prefix = `${root}/`;
  const plainPrefix = '/creator/statements/';
  const id = url.pathname.startsWith(prefix)
    ? decodeURIComponent(url.pathname.slice(prefix.length))
    : url.pathname.startsWith(plainPrefix)
      ? decodeURIComponent(url.pathname.slice(plainPrefix.length))
      : null;
  return id ? { kind: 'detail', locale, id, cursor, from } : null;
}

/** Opaque route coordinates shared only by the active QueryClient and current identity. */
export class CreatorStatementWindows {
  private version = 0;
  private listeners = new Set<() => void>();
  private users = 0;
  private list: Path | undefined;
  private lines: LinePath | undefined;
  private route: CreatorStatementsAddress | null = null;
  private source: string | null = null;
  private pending: Pending | null = null;
  private opened: string | null = null;
  private candidate: Candidate | null = null;

  constructor(readonly identity: string) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  snapshot = () => this.version;
  private publish() {
    this.version++;
    this.listeners.forEach((listener) => listener());
  }

  mount() {
    this.users++;
    return () => {
      this.users--;
      queueMicrotask(() => {
        if (this.users === 0 && !this.pending) this.reset();
      });
    };
  }

  reset() {
    this.cancelFocus();
    this.list = undefined;
    this.lines = undefined;
    this.opened = null;
    this.route = null;
    this.source = null;
    this.pending = null;
    this.publish();
  }

  private initialize(address: CreatorStatementsAddress, source: string) {
    this.cancelFocus();
    this.pending = null;
    if (address.kind !== 'detail' || address.id !== this.opened || address.from !== this.list?.current)
      this.opened = null;
    this.route = address;
    this.source = source;
    this.list = initialPath(address.kind === 'list' ? address.cursor : address.from);
    this.lines = address.kind === 'detail' ? { statementId: address.id, ...initialPath(address.cursor) } : undefined;
    this.publish();
  }

  private commit(pending: Pending, source: string) {
    const { movement, target } = pending;
    switch (movement) {
      case 'list-next':
      case 'list-previous':
        if (target.kind === 'list' && this.list)
          this.list = moved(this.list, target.cursor, movement === 'list-next' ? 'next' : 'previous');
        break;
      case 'list-restart':
        if (target.kind === 'list') this.list = initialPath(null);
        break;
      case 'line-next':
      case 'line-previous':
        if (target.kind === 'detail' && this.lines?.statementId === target.id) {
          this.lines = {
            ...moved(this.lines, target.cursor, movement === 'line-next' ? 'next' : 'previous'),
            statementId: target.id,
          };
        }
        break;
      case 'line-restart':
        if (target.kind === 'detail') this.lines = { statementId: target.id, ...initialPath(null) };
        break;
      case 'list-restore':
      case 'line-restore':
        break;
      case 'open':
        if (target.kind === 'detail') {
          this.opened = target.id;
          if (this.list?.current !== target.from) this.list = initialPath(target.from);
          this.lines = { statementId: target.id, ...initialPath(target.cursor) };
        }
        break;
      case 'return':
        this.opened = null;
        if (target.kind === 'list') {
          if (this.list?.current !== target.cursor) this.list = initialPath(target.cursor);
          this.lines = undefined;
        }
        break;
    }
    this.route = target;
    this.source = source;
    this.pending = null;
    this.publish();
  }

  admit(address: CreatorStatementsAddress, source: string, page: Page, isCurrent: boolean): string | null {
    if (!isCurrent) {
      this.reset();
      return null;
    }
    if (page.kind === 'denied') this.opened = null;
    const pending = this.pending;
    if (pending && sameStatementsAddress(pending.target, address)) {
      this.route = address;
      this.source = source;
      if (page.kind === 'denied') {
        if (address.kind === 'list') {
          this.list = undefined;
          this.lines = undefined;
        } else this.lines = undefined;
        this.pending = null;
        this.cancelFocus();
        this.publish();
        return null;
      }
      const ready =
        pending.movement === 'open'
          ? pageReady(page, address)
          : pending.movement === 'return' || pending.movement.startsWith('list-')
            ? pageReady(page, address)
            : linesReady(page, address);
      if (!ready) {
        this.cancelFocus();
        this.publish();
        return null;
      }
      let focus: string | null = null;
      if (pending.focus) {
        if (pending.movement.startsWith('list-')) focus = 'statements-heading';
        else if (pending.movement.startsWith('line-')) focus = 'statement-lines';
        else if (
          pending.movement === 'return' &&
          page.kind === 'ready' &&
          'payoutStatements' in page &&
          page.payoutStatements.some((row) => row.id === this.opened)
        )
          focus = 'statement-row-' + this.opened;
      }
      this.cancelFocus();
      this.commit(pending, source);
      return focus;
    }
    if (this.route && sameStatementsAddress(this.route, address) && this.source === source) return null;
    this.initialize(address, source);
    if (page.kind === 'denied') {
      if (address.kind === 'list') {
        this.list = undefined;
        this.lines = undefined;
      } else this.lines = undefined;
      this.publish();
    }
    return null;
  }

  failed(address: CreatorStatementsAddress, source: string, isCurrent: boolean) {
    if (!isCurrent) {
      this.reset();
      return;
    }
    if (this.pending && sameStatementsAddress(this.pending.target, address)) {
      this.route = address;
      this.source = source;
      this.cancelFocus();
      this.publish();
      return;
    }
    if (!this.route || !sameStatementsAddress(this.route, address) || this.source !== source) {
      this.initialize(address, source);
      this.list = undefined;
      this.lines = undefined;
      this.publish();
    }
  }

  private pathFor(address: CreatorStatementsAddress) {
    const path = address.kind === 'list' ? this.list : this.lines?.statementId === address.id ? this.lines : undefined;
    return path?.current === address.cursor ? path : undefined;
  }

  private restoring(address: CreatorStatementsAddress) {
    const pending = this.pending;
    if (
      pending &&
      sameStatementsAddress(pending.target, address) &&
      (pending.movement === 'list-next' || pending.movement === 'line-next')
    )
      return pending.source.cursor;
  }

  controls(address: CreatorStatementsAddress, page: Page): PageTrail {
    const path = this.pathFor(address);
    if (address.kind === 'list' ? pageReady(page, address) : linesReady(page, address))
      return path?.trail ?? startTrail(address.cursor ?? undefined);
    // A failed read has no new rank. Keep the exact source reachable, including a cursor-free restart.
    const previous = this.restoring(address) ?? path?.trail.prior.at(-1);
    return { page: null, prior: previous ? [previous] : [] };
  }

  markPageActivation(href: string, locale: string, requestFocus: boolean) {
    this.cancelFocus();
    if (!requestFocus) return;
    const target = parseAddress(href, locale);
    if (!target) return;
    this.watchFocus(encodeAddress(target));
  }

  private watchFocus(targetId: string) {
    const anchor = document.activeElement;
    const cancel = () => this.cancelFocus();
    const onFocus = (event: FocusEvent) => {
      const node = event.target;
      if (node === anchor || node === document.body || node === document.getElementById('main-content')) return;
      if (node instanceof Element && node.closest('[role="alertdialog"]')) return;
      cancel();
    };
    document.addEventListener('focusin', onFocus);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    this.candidate = {
      targetId,
      cancel: () => {
        document.removeEventListener('focusin', onFocus);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', cancel, true);
      },
    };
  }

  cancelFocus() {
    this.candidate?.cancel();
    this.candidate = null;
    if (this.pending?.focus) this.pending = { ...this.pending, focus: false };
  }

  stayed() {
    this.cancelFocus();
  }

  // History traversal can arrive without activating a Back link or running a link blocker.
  observeReturn(source: CreatorStatementsAddress, page: Page, token: string, href: string, current: boolean) {
    if (!current || source.kind !== 'detail' || source.id !== this.opened || !pageReady(page, source)) return;
    const target = parseAddress(href, source.locale);
    if (target?.kind !== 'list' || target.cursor !== source.from || this.pending?.movement === 'return') return;
    this.prepareDeparture(source, page, token, href, true);
  }

  prepareDeparture(
    source: CreatorStatementsAddress,
    page: Page,
    sourceToken: string,
    href: string,
    isCurrent: boolean,
  ): boolean {
    const target = parseAddress(href, source.locale);
    if (!target) {
      this.reset();
      return true;
    }
    if (sameStatementsAddress(source, target)) return true;
    if (!isCurrent) return false;

    let movement: Movement | undefined;
    if (source.kind === 'list' && target.kind === 'list') {
      if (target.cursor === this.restoring(source)) movement = 'list-restore';
      else if (target.cursor === null) movement = 'list-restart';
      else if (this.pathFor(source)?.trail.prior.includes(target.cursor)) movement = 'list-previous';
      else if (page.kind === 'ready' && 'payoutStatements' in page && page.next && target.cursor === page.next)
        movement = 'list-next';
    } else if (source.kind === 'list' && target.kind === 'detail') {
      const rowIsCurrent =
        page.kind === 'ready' &&
        'payoutStatements' in page &&
        page.payoutStatements.some((statement) => statement.id === target.id);
      if (rowIsCurrent && target.cursor === null && target.from === source.cursor) movement = 'open';
    } else if (
      source.kind === 'detail' &&
      target.kind === 'detail' &&
      source.id === target.id &&
      source.from === target.from
    ) {
      if (target.cursor === this.restoring(source)) movement = 'line-restore';
      else if (target.cursor === null) movement = 'line-restart';
      else if (this.pathFor(source)?.trail.prior.includes(target.cursor)) movement = 'line-previous';
      else if (
        linesReady(page, source) &&
        page.kind === 'ready' &&
        'statement' in page &&
        page.lines.kind === 'ready' &&
        page.lines.next &&
        target.cursor === page.lines.next
      )
        movement = 'line-next';
    } else if (source.kind === 'detail' && target.kind === 'list' && target.cursor === source.from) movement = 'return';

    if (!movement) {
      this.reset();
      return true;
    }
    const targetId = encodeAddress(target);
    if (movement === 'return' && source.kind === 'detail' && source.id === this.opened && pageReady(page, source)) {
      this.cancelFocus();
      this.watchFocus(targetId);
    }
    const focus =
      (movement === 'return' || movement.startsWith('list-') || movement.startsWith('line-')) &&
      this.candidate?.targetId === targetId;
    this.pending = { movement, source, target, focus: !!focus };
    this.route = source;
    this.source = sourceToken;
    if (!focus) this.cancelFocus();
    this.publish();
    return true;
  }
}

const stores = new WeakMap<object, CreatorStatementWindows>();

export function creatorStatementWindows(owner: object, identity: string) {
  let visit = stores.get(owner);
  if (!visit || visit.identity !== identity) {
    visit?.reset();
    visit = new CreatorStatementWindows(identity);
    stores.set(owner, visit);
  }
  return visit;
}
