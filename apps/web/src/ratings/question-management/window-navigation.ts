import type { SparseTurn } from '../../search/use-sparse-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import type { QueryClient } from '@tanstack/react-query';
import type { BrowserObservationSnapshot } from '../../reader/lifetime/index';
import type { QuestionManagementVisit } from './types';

type Cursor = string | null;
type Address = { selectedQuestionId: string | null; cursor: Cursor };

/** Coordinates only. A failed target never changes the accepted path. */
export class QuestionWindow {
  trail: PageTrail;
  current: Cursor;
  accepted = false;
  moved = false;
  sparse: SparseTurn = {};
  target: { cursor: Cursor } | null = null;

  constructor(cursor: Cursor) {
    this.current = cursor;
    this.trail = startTrail(cursor ?? undefined);
  }

  stage(cursor: Cursor) {
    if (this.target) return false;
    this.target = { cursor };
    return true;
  }

  accept(cursor: Cursor) {
    if (this.target && this.target.cursor !== cursor) return false;
    this.moved = this.accepted && !!this.target;
    if (!this.accepted) this.trail = startTrail(cursor ?? undefined);
    else if (this.current !== cursor && this.sparse.target !== cursor) {
      this.sparse = {};
      const movement = cursor === null ? 'first' : this.trail.prior.includes(cursor) ? 'previous' : 'next';
      this.trail = advanceTrail(this.trail, this.current ?? undefined, cursor ?? undefined, movement);
    }
    this.current = cursor;
    this.accepted = true;
    this.target = null;
    return true;
  }

  get requested() {
    return this.target ? this.target.cursor : this.current;
  }
}

export class QuestionManagementWindows {
  active = true;
  directory: QuestionWindow;
  history = new QuestionWindow(null);
  expected: Address | null = null;
  focus: { region: 'directory' | 'history'; eligible: () => boolean } | null = null;

  constructor(
    public source: QuestionManagementVisit,
    readonly observation: BrowserObservationSnapshot,
    readonly locale: string,
  ) {
    this.directory = new QuestionWindow(source.cursor);
  }

  retire() {
    this.active = false;
    this.directory = new QuestionWindow(null);
    this.history = new QuestionWindow(null);
    this.expected = null;
    this.focus = null;
  }

  /** Called by the route's existing navigation observer, after the blocker decision. */
  moving(address: Address | null) {
    if (!address || address.selectedQuestionId !== this.source.selectedQuestionId) {
      this.retire();
      return;
    }
    this.directory.target = { cursor: address.cursor };
    this.expected = address;
  }
}

const visits = new WeakMap<QueryClient, QuestionManagementWindows>();

/** One eligible named-route visit per QueryClient; no retained page bodies. */
export function questionManagementWindows(
  client: QueryClient,
  source: QuestionManagementVisit,
  observation: BrowserObservationSnapshot,
  locale: string,
) {
  let visit = visits.get(client);
  if (visit?.active) {
    const previous = visit.source;
    const sameAuthority =
      visit.observation === observation &&
      visit.locale === locale &&
      previous.realmId === source.realmId &&
      previous.viewer === source.viewer &&
      previous.credentialEpisode === source.credentialEpisode &&
      previous.csrfEpisode === source.csrfEpisode;
    const movement =
      visit.expected &&
      previous.cursor !== source.cursor &&
      visit.expected.cursor === source.cursor &&
      visit.expected.selectedQuestionId === source.selectedQuestionId &&
      previous.selectedQuestionId === source.selectedQuestionId;
    if (sameAuthority && (previous === source || movement)) {
      if (previous !== source) {
        // A Router Back/Forward target can replace a failed, still-staged target.
        visit.directory.target = { cursor: source.cursor };
        visit.source = source;
        visit.expected = null;
      }
      return visit;
    }
    visit.retire();
  }
  visit = new QuestionManagementWindows(source, observation, locale);
  visits.set(client, visit);
  return visit;
}
