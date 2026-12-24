import type { FakeRoute } from '../fake-modules';
import { bookFollowRoutes } from './book-follows';

export const discoveryAuthor = '01a1a000-0000-7000-8000-003000000013';
let follows = new Set<string>();
export function resetDiscoveryFollow() {
  follows = new Set();
}

type Reviewer = { id: string; handle: string; displayName: string };
let selected: { reviewer: Reviewer; subject: string; follows: Set<string> } | undefined;

/** The public account lookup supplies a Subject ID distinct from the account's ID. */
export function prepareReviewFollow(reviewer: Reviewer) {
  const visit = { reviewer, subject: crypto.randomUUID(), follows: new Set<string>() };
  selected = visit;
  return () => {
    if (selected === visit) selected = undefined;
  };
}

export const routes: FakeRoute[] = [
  ...bookFollowRoutes(
    (id) => id === discoveryAuthor,
    () => follows,
  ),
  ...bookFollowRoutes(
    (id) => id === selected?.subject,
    () => selected!.follows,
  ),
  {
    method: 'GET',
    path: '/v1/accounts',
    story: ({ request }) => {
      if (!selected || new URL(request.url).searchParams.get('handle') !== selected.reviewer.handle) return;
      const { subject, reviewer } = selected;
      return {
        status: 200,
        accounts: [
          {
            ...reviewer,
            state: 'active',
            subject: { id: subject, label: reviewer.displayName, type: 'schema:Person' },
          },
        ],
      };
    },
  },
];
