import { expect, userEvent, within } from 'storybook/test';
import { inboxContent } from '../../../inbox/adapters/presentation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const title = 'Reading together';
const summary = 'A new post on a thread you watch';

export async function openWatchGroup(list: HTMLElement) {
  const group = within(list).getByText(title, { selector: 'summary bdi' }).closest('summary');
  if (!group) throw new Error('Missing watched conversation disclosure');
  const preview = within(group).getByText(summary);
  await expect(preview).toBeVisible();
  await expect(within(group).getByText('2')).toBeVisible();
  await expect(group).toHaveTextContent(m.inbox_unread_count({ count: '2' }));
  await userEvent.click(group);
  await expect(preview).not.toBeVisible();
  const conversation = within(list).getByRole('list', { name: title });
  await expect(conversation).toBeVisible();
  const members = within(conversation).getAllByRole('listitem');
  await expect(members.map((row) => row.dataset.kind)).toEqual(['thread_watch', 'mention']);
  const watch = within(members[0]!);
  await expect(watch.getByText(m.inbox_kind_thread_activity())).toBeVisible();
  await expect(watch.getByRole('link', { name: /^A new post on a thread you watch\./ })).toHaveAttribute(
    'href',
    inboxContent.threadHref(getLocale(), {
      id: '01a17a3b-0884-721b-91ef-d7ffd7bb58f1',
      title,
      postId: '01a17a3b-0884-721b-91ef-d7ffd7bb58f2',
    }),
  );
  return watch;
}
