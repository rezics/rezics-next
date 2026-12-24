import { expect, test } from 'bun:test';
import { importConversation } from '@rezics/document/conversation-import';
import { readConversations } from '@rezics/conversation-export';
import { plan, project } from '../src/projection';
import { bundle } from '../src/bundle';
import { comparison } from '../src/compare';

const source = importConversation('## User\nWhere?\n## Assistant\nThe harbour\n## Assistant\nPRIVATE');
const { messages } = source.conversation;
messages[2]!.parentId = messages[0]!.id;
const attachment = { messageId: messages[2]!.id, name: 'media-1.png', file: new Blob(['PRIVATE']) };
const item = { ...source, media: [attachment] };

test('copy and ZIP operate on the visible branch, including media selection and anonymization', async () => {
  const visible = { ...item, currentId: messages[1]!.id };
  const branch = project(visible, plan(visible));
  expect(branch.conversation.messages).toHaveLength(2);
  expect(project(visible, { ...plan(visible), scope: 'all' }).media).toHaveLength(1);
  expect(branch.media).toBeUndefined();
  const zipped = await bundle([branch, branch], 'json', true);
  const unpacked = await readConversations([new File([zipped], 'export.zip')]);
  expect(unpacked.items.map((entry) => entry.conversation)).toEqual([branch.conversation, branch.conversation]);
  expect(JSON.stringify(unpacked)).not.toContain('PRIVATE');
  expect(project(item, { ...plan(item), anonymous: true }).media).toBeUndefined();
  expect(
    project(item, { ...plan(item), replacements: [{ find: 'PRIVATE', replace: 'Edited' }] }).media,
  ).toBeUndefined();
  expect(item.media).toHaveLength(1);
});

test('the two sides of an edited comparison cannot inherit each other’s prompts', () => {
  const record = source.conversation;
  const c = comparison(
    [
      { record, message: messages[1]! },
      { record, message: messages[2]! },
    ],
    'My review',
  );
  expect(c.messages[1]!.parentId).toBe(c.messages[0]!.id);
  expect(c.messages[3]!.parentId).toBe(c.messages[2]!.id);
  expect(c.messages[1]!.parentId).not.toBe(c.messages[3]!.parentId);
  expect(c.messages[4]!.parentId).toBeUndefined();
  expect(c.edited).toBe(true);
});
