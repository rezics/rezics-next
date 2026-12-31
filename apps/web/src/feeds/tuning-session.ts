import type { AnyRouter } from '@tanstack/react-router';
import type { Tab } from './home-tab-names';
import { feedPath, homeFeedTabLink } from './model';
import type { LearningHistory } from './learning';
import type { Interests, Tuning } from './tuning';

declare module '@tanstack/react-router' {
  interface HistoryState {
    recommendationVisit?: string;
  }
}

type Session = {
  visit?: { id: string; ticket: string; key?: string; stop: () => void };
  key: symbol;
  temporary: Map<string, Tuning>;
  learned: Map<string, Interests>;
  observed: LearningHistory;
  orders: Map<string, WeakMap<object, string[]>>;
};
const sessions = new WeakMap<object, Session>();
export function sessionFor(owner: object) {
  let session = sessions.get(owner);
  if (!session) {
    session = { key: Symbol(), temporary: new Map(), learned: new Map(), observed: new Map(), orders: new Map() };
    sessions.set(owner, session);
  }
  return session;
}

// A copied link, reload or return to the same feed cannot replay a Settings action.
// Only an opaque ticket enters history. The requested feed stays with this reader's session.
export function openRecommendationVisit(router: AnyRouter, session: Session, locale: string, { id, stream }: Tab) {
  session.visit?.stop();
  const href = stream ? homeFeedTabLink(locale, id).href : `/${locale}${feedPath(id)}`;
  const ticket = crypto.randomUUID();
  const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    const visit = session.visit;
    const { recommendationVisit, __TSR_key: key } = toLocation.state;
    if (!visit || !key || recommendationVisit !== ticket || (visit.key && visit.key !== key)) clear();
    else visit.key = key;
  });
  function clear() {
    stop();
    if (session.visit?.ticket === ticket) delete session.visit;
  }
  session.visit = { id, ticket, stop: clear };
  void router.navigate({ href, state: { recommendationVisit: ticket }, hashScrollIntoView: false }).then(() => {
    if (router.history.location.state.recommendationVisit !== ticket) clear();
  }, clear);
}

export function takeRecommendationVisit(router: AnyRouter, session: Session, id: string) {
  const visit = session.visit;
  if (!visit || id !== visit.id) return false;
  const { recommendationVisit, __TSR_key: key } = router.history.location.state;
  if (!key || visit.key !== key || recommendationVisit !== visit.ticket) return false;
  visit.stop();
  return true;
}
