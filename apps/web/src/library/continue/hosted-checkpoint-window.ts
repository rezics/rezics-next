import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import type { RecoveryObservation, RecoveryObserver } from '../application';
import type { Locale } from '../../paraglide/runtime.js';
import {
  HOSTED_CHECKPOINT_PREDECESSORS,
  type HostedCheckpointRead,
  type HostedCheckpointResult,
} from './hosted-checkpoint-source';

export type HostedCheckpointWindowSnapshot = {
  result: HostedCheckpointResult | { state: 'loading' };
  busy: boolean;
  cursor: string | null;
  previous: boolean;
  trail?: PageTrail;
  first: boolean;
};
type Movement = { cursor: string | null; direction: 'first' | 'next' | 'previous' | 'refresh' };
export type CheckpointReturnPage = { cursor: string | null; path: readonly (string | null)[]; page?: number | null };
const withdrawn: HostedCheckpointWindowSnapshot = {
  result: { state: 'loading' },
  busy: true,
  cursor: null,
  previous: false,
  first: false,
};
const signedOut: HostedCheckpointWindowSnapshot = { ...withdrawn, result: { state: 'signed-out' }, busy: false };

/** A single private replacement page, eight accepted predecessors and one in-flight native read. */
export class HostedCheckpointWindow {
  private owner: RecoveryObservation;
  private snapshot: HostedCheckpointWindowSnapshot = withdrawn;
  private trail = startTrail(undefined);
  private accepted: string | null = null;
  private movement: Movement = { cursor: null, direction: 'first' };
  private listeners = new Set<() => void>();
  private stopObserver: (() => void) | undefined;
  private pendingReplacement: (() => void) | undefined;
  private request: AbortController | undefined;
  private active = false;
  private episode = 0;

  constructor(
    private readonly observer: RecoveryObserver,
    private readonly locale: Locale,
    private readonly read: HostedCheckpointRead,
    private readonly publish: (notify: () => void) => void,
  ) {
    this.owner = observer.read();
  }

  /** Identity comparison withdraws old data even before React processes the observer notification. */
  getSnapshot = (): HostedCheckpointWindowSnapshot =>
    this.observer.read().identity === this.owner.identity ? this.snapshot : withdrawn;
  getServerSnapshot = (): HostedCheckpointWindowSnapshot => withdrawn;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  start(page?: CheckpointReturnPage) {
    const initial = this.observer.read();
    this.stopObserver = this.observer.subscribe(this.observe);
    this.active = true;
    this.owner = this.observer.read();
    this.open(this.owner.identity === initial.identity ? page : undefined);
    return () => this.dispose();
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }

  private observe = () => {
    const owner = this.observer.read();
    if (!this.active || owner.identity === this.owner.identity) return;
    this.owner = owner;
    // A sibling can create its viewer query during render. Withdraw the old page immediately
    // and let the shared observer publish one replacement for the latest reader.
    this.withdraw(owner.subject ? withdrawn : signedOut);
    if (this.pendingReplacement || !this.active) return;
    const replace = () => {
      // A cleanup and remount can reuse this window before the queue drains.
      if (this.pendingReplacement !== replace) return;
      this.pendingReplacement = undefined;
      this.owner = this.observer.read();
      this.open();
    };
    this.pendingReplacement = replace;
    this.publish(replace);
  };

  private withdraw(snapshot: HostedCheckpointWindowSnapshot) {
    this.episode += 1;
    this.snapshot = snapshot;
    this.trail = startTrail(undefined);
    this.accepted = null;
    this.movement = { cursor: null, direction: 'first' };
    const request = this.request;
    this.request = undefined;
    request?.abort();
  }

  private open(page?: CheckpointReturnPage) {
    if (!this.owner.subject) {
      this.snapshot = signedOut;
      this.emit();
      return;
    }
    if (page?.cursor) {
      this.trail = {
        page: page.page ?? (page.path[0] === null ? page.path.length + 1 : null),
        prior: page.path.slice(-HOSTED_CHECKPOINT_PREDECESSORS).map((cursor) => cursor ?? undefined),
      };
      this.accepted = page.cursor;
      this.movement = { cursor: page.cursor, direction: 'refresh' };
    }
    void this.load(this.movement);
  }

  private current(owner: RecoveryObservation, episode: number) {
    return this.active && episode === this.episode && owner.identity === this.observer.read().identity;
  }

  private async load(movement: Movement) {
    const owner = this.owner;
    if (!this.active || !owner.subject || owner.identity !== this.observer.read().identity) return;
    this.request?.abort();
    const request = new AbortController();
    this.request = request;
    const episode = ++this.episode;
    this.movement = movement;
    this.snapshot = {
      result: { state: 'loading' },
      busy: true,
      cursor: movement.cursor,
      previous: false,
      first: movement.cursor !== null,
    };
    this.emit();
    if (!this.current(owner, episode) || request.signal.aborted) return;
    let result: HostedCheckpointResult;
    try {
      result = await this.read(
        {
          viewer: owner.subject,
          locale: this.locale,
          ...(movement.cursor === null ? {} : { cursor: movement.cursor }),
        },
        request.signal,
      );
    } catch (error) {
      if (!this.current(owner, episode) || request.signal.aborted) return;
      // A rejected browser/server transport is a failed read, never an empty page.
      result = { state: 'unavailable' };
    }
    if (!this.current(owner, episode) || request.signal.aborted) return;
    if (result.state === 'loaded') {
      if (movement.direction !== 'refresh') {
        this.trail = advanceTrail(
          this.trail,
          this.accepted ?? undefined,
          movement.cursor ?? undefined,
          movement.direction,
          HOSTED_CHECKPOINT_PREDECESSORS,
        );
      }
      this.accepted = movement.cursor;
    } else if (result.state === 'signed-out' || result.state === 'denied' || result.state === 'stale') {
      this.trail = startTrail(undefined);
      this.accepted = null;
    }
    this.snapshot = {
      result,
      busy: false,
      cursor: movement.cursor,
      previous: result.state === 'loaded' && this.trail.prior.length > 0,
      ...(result.state === 'loaded' ? { trail: this.trail } : {}),
      first: movement.cursor !== null || result.state === 'stale',
    };
    this.emit();
  }

  /** Controls capture the displayed snapshot; callbacks from retired pages cannot navigate a new owner. */
  private canUse(snapshot: HostedCheckpointWindowSnapshot) {
    return (
      this.active &&
      snapshot === this.snapshot &&
      !snapshot.busy &&
      this.owner.identity === this.observer.read().identity
    );
  }
  returnPage(snapshot: HostedCheckpointWindowSnapshot): CheckpointReturnPage | undefined {
    return this.canUse(snapshot) && snapshot.result.state === 'loaded'
      ? { cursor: this.accepted, path: this.trail.prior.map((cursor) => cursor ?? null), page: this.trail.page }
      : undefined;
  }
  next(snapshot: HostedCheckpointWindowSnapshot) {
    if (!this.canUse(snapshot) || snapshot.result.state !== 'loaded' || !snapshot.result.nextCursor) return;
    void this.load({ cursor: snapshot.result.nextCursor, direction: 'next' });
  }
  previous(snapshot: HostedCheckpointWindowSnapshot, target = this.trail.prior.at(-1)) {
    if (!this.canUse(snapshot) || !snapshot.previous || !this.trail.prior.includes(target)) return;
    void this.load({ cursor: target ?? null, direction: 'previous' });
  }
  first(snapshot: HostedCheckpointWindowSnapshot) {
    if (!this.canUse(snapshot)) return;
    void this.load({ cursor: null, direction: 'first' });
  }
  retry(snapshot: HostedCheckpointWindowSnapshot) {
    if (!this.canUse(snapshot) || snapshot.result.state !== 'unavailable') return;
    void this.load(this.movement);
  }
  refresh(snapshot: HostedCheckpointWindowSnapshot) {
    if (!this.canUse(snapshot) || snapshot.result.state !== 'loaded') return;
    void this.load({ cursor: this.accepted, direction: 'refresh' });
  }
  dispose() {
    this.active = false;
    this.pendingReplacement = undefined;
    this.stopObserver?.();
    this.stopObserver = undefined;
    this.withdraw(withdrawn);
    this.emit();
  }
}
