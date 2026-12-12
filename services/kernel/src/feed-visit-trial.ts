// Disposable F1 attribution. Only the existing instrumented browser Feed requests open a meter.
import { AsyncLocalStorage } from 'node:async_hooks';

const names = [
  'application', 'admitFollow', 'admitLibrary', 'admitProgress', 'admitDiscovery',
  'cursorIn', 'firstDiscovery', 'firstContinue', 'firstFollowing', 'conversation',
  'context', 'personal', 'currentDiscovery', 'reactions', 'advicePlan',
  'subjectReactions', 'followSupport', 'confirmConversation', 'curators', 'freshDiscovery',
  'freshContinue', 'freshFollowing', 'finalDiscovery', 'reopenCards', 'personalFinal',
  'adviceFinal', 'viewerFollows', 'cursorOut', 'closeDiscovery', 'factsPrepare',
  'factsRead', 'factsCurrent', 'subjectActions', 'typedActions', 'continueSource',
  'continueVersion', 'continueMembership', 'continueOriginals', 'continueResolve', 'continueFacts',
  'continueSummaries',
] as const;

export type FeedCost = {
  start: number;
  overflow: number;
  spans: [number, number, number, number][];
};

export const feedCost = new AsyncLocalStorage<FeedCost>();
const unmeasured = <T>(value: T): T => value;

// Evaluate priceFeed(name) *before* evaluating the operation. Keep the original
// promise, caller, arguments, failure and deadlines. A synchronous throw leaves
// an open span, which makes the interval unsuitable for a performance claim.
export function priceFeed(name: (typeof names)[number]): typeof unmeasured {
  const visit = feedCost.getStore();
  if (!visit) return unmeasured;
  if (visit.spans.length >= 96) {
    visit.overflow++;
    return unmeasured;
  }
  const elapsed = () => Math.round(1000 * (performance.now() - visit.start));
  const span: FeedCost['spans'][number] = [names.indexOf(name), elapsed(), 0, 0];
  visit.spans.push(span);
  const end = (status: number) => {
    span[2] = elapsed();
    span[3] = status;
  };
  return <T>(value: T): T => {
    if (value instanceof Promise) {
      void value.then(() => end(1), () => end(2));
    } else {
      end(value === undefined ? 3 : 4);
    }
    return value;
  };
}
