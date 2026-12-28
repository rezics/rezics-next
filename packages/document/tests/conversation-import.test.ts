// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { documentText } from '../src/index.ts';
import { importConversation, skippedWritingBlocks } from '../src/conversation-import.ts';

const turn = (role: string, text: string, parent: string | null, metadata = {}) => ({
  parent,
  message: { author: { role }, content: { content_type: 'text', parts: [text] }, metadata },
});

test('ChatGPT preserves competing answers across hidden nodes and keeps model evidence on its own turn', () => {
  const source = JSON.stringify({
    title: 'Sound',
    current_node: 'result',
    mapping: {
      a: turn('assistant', 'First **answer**', 'user', {
        model_slug: 'model-one',
        citations: [{ metadata: { title: 'Reference', url: 'https://example.org' } }],
      }),
      b: turn('assistant', 'Second answer', 'internal'),
      result: turn('tool', 'Private tool output', 'a'),
      internal: turn('assistant', 'Private setup', 'user', {
        is_visually_hidden_from_conversation: true,
        writing_blocks: { content: 'Private setup draft' },
      }),
      user: turn('user', 'Where does the echo come from?', 'root'),
      root: turn('system', 'Private instructions', null),
    },
  });
  const { conversation, warnings, currentId } = importConversation(source);
  expect(currentId).toBe('m2');
  expect(conversation.messages.map((item) => [item.parentId, item.generation?.sourceModelName])).toEqual([
    [undefined, undefined],
    ['m1', 'model-one'],
    ['m1', undefined],
  ]);
  expect(conversation.messages[1]?.references).toEqual([{ title: 'Reference', url: 'https://example.org' }]);
  expect(JSON.stringify(conversation)).not.toContain('Private');
  expect(warnings).toContain('Hidden context, tools or unsupported messages were omitted.');
  expect(warnings).not.toContain(skippedWritingBlocks);
  expect(importConversation(source).conversation).toEqual(conversation);
  expect(() => importConversation(JSON.stringify({ mapping: { a: { parent: 'a' } } }))).toThrow();
  expect(() => importConversation('[' + source + ',' + source + ']')).toThrow();
});

test('ChatGPT warns once for skipped writing blocks on any visible branch without disclosing the draft', () => {
  const read = (first?: unknown, other?: unknown) =>
    importConversation(
      JSON.stringify({
        current_node: 'a',
        mapping: {
          user: turn('user', 'Increase from 24 to 30?', null),
          a: turn('assistant', 'Six more.', 'user', { model_slug: 'a', writing_blocks: first }),
          b: turn('assistant', '20 percent.', 'user', { model_slug: 'b', writing_blocks: other }),
        },
      }),
    );
  const baseline = read();
  expect(baseline.warnings).toEqual([]);
  expect(read([], { content: '' })).toEqual(baseline);
  expect(read({}, [null, { content: '  ' }])).toEqual(baseline);
  const draft = { content: 'Private correction to 25 percent.' };
  const result = read(undefined, draft);
  expect(result.warnings).toEqual([skippedWritingBlocks]);
  expect(result.conversation).toEqual(baseline.conversation);
  expect(JSON.stringify(result)).not.toContain('Private');
  expect(read([{}, draft])).toEqual(result);
  expect(read(draft, [draft])).toEqual(result);
});

test('Telegram separates speakers with the same name and keeps replies distinct from history', () => {
  const { conversation } = importConversation(
    JSON.stringify({
      messages: [
        { type: 'message', id: 1, from_id: 'user1', from: 'R', text: ['Hello ', { type: 'bold', text: 'world' }] },
        { type: 'message', id: 2, from_id: 'user2', from: 'R', text: 'Question' },
        { type: 'message', id: 3, from_id: 'user2', from: 'R', text: 'Answer', reply_to_message_id: 1 },
      ],
    }),
  );
  expect(conversation.participants).toHaveLength(2);
  expect(documentText(conversation.messages[0]!.body)).toBe('Hello world');
  expect(conversation.messages[2]).toMatchObject({ participantId: 'p2', parentId: 'm2', replyTo: 'm1' });
});

test('speaker headings inside Markdown code fences stay in the original message', () => {
  const { conversation } = importConversation('# A\n## Human Kai\nHow?\n## Agent A\n~~~\n## User\n~~~');
  expect(conversation.messages).toHaveLength(2);
  expect(documentText(conversation.messages[1]!.body)).toContain('## User');
});

test('selected Codex events and Gemini contents discard internal output and model guesses', () => {
  const codex = [
    { type: 'response_item', payload: { type: 'function_call', arguments: 'private' } },
    {
      type: 'response_item',
      payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Visible' }] },
    },
  ]
    .map((event) => JSON.stringify(event))
    .join('\n');
  const gemini = JSON.stringify({
    contents: [{ role: 'model', parts: [{ text: 'private', thought: true }, { text: 'Visible' }] }],
  });
  for (const source of [codex, gemini]) {
    const { conversation } = importConversation(source);
    expect(conversation.messages).toHaveLength(1);
    expect(conversation.messages[0]?.generation).toBeUndefined();
    expect(documentText(conversation.messages[0]!.body)).toBe('Visible');
  }
});
