import type { QueryClient } from '@tanstack/react-query';

export const shellFollowingQueryKey = (subject: string | null) => ['shell-communities', subject] as const;

/** A Follow can change previews on every work. An entry can only change its own Subject. */
export function refreshWorkAudience(client: QueryClient, viewer: string, subjectId?: string) {
  const queryKey = subjectId ? ['work-audience', viewer, subjectId] : ['work-audience', viewer];
  void client.cancelQueries({ queryKey });
  void client.invalidateQueries({ queryKey });
}

/** Refresh only the acting viewer's existing private readers after a confirmed write. */
export function refreshFollowing(client: QueryClient, subject: string, removedRow: boolean) {
  // Following applies removals and private re-follows locally, preserving its current
  // cursor and other uncertain row actions. Never walk another page to fill the gap.
  // Target-page controls instead refresh any mounted Following reader.
  const following = { queryKey: ['mine-following', subject] };
  // Cancellation also covers a first read with no data: ordinary invalidation
  // would otherwise let that pre-write response become the visible list.
  void client.cancelQueries(following);
  void client.invalidateQueries({
    ...following,
    refetchType: removedRow ? 'none' : 'active',
  });
  const shell = { queryKey: shellFollowingQueryKey(subject) };
  void client.cancelQueries(shell);
  void client.invalidateQueries(shell);
  const workRatings = { queryKey: ['work-rating-sources', subject] };
  void client.cancelQueries(workRatings);
  void client.invalidateQueries(workRatings);
  refreshWorkAudience(client, subject);
  // Counts remain Accounts-authorized native reads. Never increment/decrement a
  // scalar here: canonical support and delayed maintenance can change its meaning.
  const counts = { queryKey: ['library-private-follow-counts', subject] };
  void client.cancelQueries(counts);
  void client.invalidateQueries(counts);
}
