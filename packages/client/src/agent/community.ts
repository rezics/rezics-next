import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { clubApply, clubTools, scheduleChange } from './community-club.ts';
import { notificationTools } from './community-notifications.ts';
import { publicationChange, publicationTools, publishOwn } from './community-publishing.ts';
import { discussionReaders } from './community-reading.ts';
import { followTools, watchTools } from './community-subscriptions.ts';
import { viewTools } from './community-views.ts';
import { AgentError, closed, id, type AgentContext } from './runtime.ts';

const selection = t.Object(
  { origin: t.String(), accountId: id, key: id, change: t.Union([publicationChange, scheduleChange]) },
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
  if (selected === undefined) return tools;
  if (!Value.Check(selection, selected) || selected.origin !== origin || selected.accountId !== context.account())
    throw new AgentError('Check the community selection, Kernel origin and account.');
  // The person selects one exact change. The host retains the command key across retries.
  const { key, change } = structuredClone(selected);
  return [...tools, change.kind === 'publish' ? publishOwn(context, change, key) : clubApply(context, change, key)];
}
