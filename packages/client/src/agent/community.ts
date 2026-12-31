import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { forumReadingTools } from './community-catchup.ts';
import { clubApply, clubTools, scheduleChange } from './community-club.ts';
import { notificationTools } from './community-notifications.ts';
import { publicationChange, publicationTools, publishOwn } from './community-publishing.ts';
import { discussionReaders } from './community-reading.ts';
import { followTools, watchTools } from './community-subscriptions.ts';
import { viewTools } from './community-views.ts';
import { AgentError, closed, id, type AgentContext } from './runtime.ts';

const selection = t.Object(
  {
    version: t.Literal(1),
    origin: t.String({ minLength: 1, maxLength: 1024 }),
    accountId: id,
    key: id,
    expiresAt: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    change: t.Union([publicationChange, scheduleChange]),
  },
  closed,
);
export type CommunitySelection = Static<typeof selection>;

export function communityTools(context: AgentContext, origin?: string, selected?: CommunitySelection, personal = true) {
  const tools = [
    ...discussionReaders(context, personal),
    ...viewTools(context, personal),
    ...publicationTools(context),
    ...followTools(context),
    ...watchTools(context),
    ...notificationTools(context),
    ...clubTools(context),
  ];
  if (selected === undefined) return personal ? [...tools, ...forumReadingTools(context)] : tools;
  if (!Value.Check(selection, selected) || selected.origin !== origin || selected.accountId !== context.account())
    throw new AgentError('Check the community selection, Kernel origin and account.');
  // The person selects one exact change. The host retains the command key across retries.
  const { key, change, expiresAt } = structuredClone(selected);
  function current() {
    const remaining = expiresAt - Date.now();
    if (remaining <= 0 || remaining > 600_000)
      throw new AgentError('Check the approval time and reconcile any earlier attempt before a new review.', {
        code: 'community_approval_expired',
        next: 'review_state',
      });
  }
  current();
  // A selected host cannot issue unrelated follows, acknowledgements or other community changes.
  return [
    change.kind === 'publish' ? publishOwn(context, change, key, current) : clubApply(context, change, key, current),
  ];
}
