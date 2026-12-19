import { expect, test } from 'bun:test';
import { documentText } from '@rezics/document';
import { importConversation } from '@rezics/document/conversation-import';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { readConversations, writeConversation } from '../src/index.ts';

const utf8 = new TextDecoder();
function zip(files: Record<string, Uint8Array>) {
  return new File([Uint8Array.from(zipSync(files))], 'history.zip');
}

const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0);
test('numbered ZIP shards retain intact siblings and only linked, visible media', async () => {
  const chat = (title: string) => ({
    title,
    mapping: {
      h: {
        parent: null,
        message: {
          author: { role: 'user' },
          metadata: { is_visually_hidden_from_conversation: true, attachments: [{ id: 'file-secret' }] },
          content: { content_type: 'text', parts: ['Internal'] },
        },
      },
      q: {
        parent: 'h',
        message: {
          author: { role: 'user' },
          content: {
            content_type: 'multimodal_text',
            parts: [
              'Is this sharp?',
              { content_type: 'image_asset_pointer', asset_pointer: 'file-service://file-visible' },
            ],
          },
        },
      },
    },
  });
  const file = zip({
    'data/conversations-010.json': strToU8(JSON.stringify([chat('Later')])),
    'data/conversations-002.json': strToU8(JSON.stringify([null, chat('First')])),
    'data/conversations-003.json': strToU8('[{'),
    '../conversations.json': strToU8(JSON.stringify(chat('Escaped'))),
    'other.json': strToU8(JSON.stringify(chat('Other'))),
    'file-visible-photo.png': png,
    'file-secret-photo.png': png,
    'file-unused.png': png,
  });
  const { items, warnings } = await readConversations([file]);
  expect(items.map((item) => item.conversation.title)).toEqual(['First', 'Later']);
  expect(items[0]?.media?.map((m) => [m.messageId, m.file.type])).toEqual([['m1', 'image/png']]);
  expect(JSON.stringify(items)).not.toContain('Internal');
  expect(warnings.length).toBeGreaterThan(0);
});

test('an understated ZIP size cannot truncate a record into valid JSON', async () => {
  const source = JSON.stringify({ messages: [{ role: 'user', content: 'Complete' }] });
  const broken = zip({ 'conversations.json': strToU8(source + ' '.repeat(500000)) });
  const buffer = await broken.arrayBuffer();
  const view = new DataView(buffer);
  const central = view.getUint32(view.byteLength - 6, true);
  view.setUint32(central + 24, source.length, true);
  const result = await readConversations([new File([buffer], 'partial.zip'), new File([source], 'good.json')]);
  expect(result.items).toHaveLength(1);
  expect(result.warnings.length).toBeGreaterThan(0);
});

test('Takeout groups only linked activities and never includes unrelated account details', async () => {
  const event = (title: string, day: number, link?: string) => ({
    header: 'Gemini Apps',
    title: 'Prompted ' + title,
    time: '2026-06-0' + day + 'T12:00:00Z',
    details: [{ url: link, name: 'Private location' }],
    safeHtmlItem: [
      { html: '<p>Visible &amp; <b>clear</b></p><script>Private code</script><p hidden>Private notes</p>' },
    ],
  });
  const link = 'https://gemini.google.com/app/chat_2';
  const file = zip({
    'Takeout/我的活動/Gemini 系列應用程式/我的活動.json': strToU8(
      JSON.stringify([{ header: 'Gemini 系列應用程式', title: '範例活動', safeHtmlItem: [{ html: '<p>回答</p>' }] }]),
    ),
    'Takeout/My Activity/Gemini Apps/MyActivity.json': strToU8(
      JSON.stringify([
        event('Next', 3, link),
        event('Separate', 2),
        event('First', 1, link),
        event('Also separate', 1),
        { header: 'Search', title: 'Prompted Private search' },
      ]),
    ),
    'Takeout/My Activity/Gemini Apps/MyActivity.html': strToU8(
      '<div class="outer-cell"><div class="header-cell"><p>Gemini Apps<br></p></div>' +
        '<div class="content-cell">Prompted&nbsp;Question<br>Nov 2, 2026, 1:00:00 PM UTC<br>' +
        '<pre><code>2 &lt; 3</code></pre></div><div class="content-cell">Private location</div></div>',
    ),
  });
  const { items } = await readConversations([file]);
  expect(items).toHaveLength(5);
  const localized = items.find((item) => item.conversation.title === '範例活動')!;
  expect(localized.conversation.participants[0]?.kind).toBe('unknown');
  expect(documentText(localized.conversation.messages[1]!.body)).toBe('回答');
  expect(JSON.stringify(items)).not.toContain('Private');
  const grouped = items.find((row) => row.conversation.title === 'First')!.conversation;
  expect(grouped.messages.map((m) => documentText(m.body))).toEqual([
    'First',
    'Visible & clear',
    'Next',
    'Visible & clear',
  ]);
  const html = items.find((row) => row.conversation.title === 'Question')!.conversation;
  expect(html.messages[1]?.body.doc.content?.[0]?.type).toBe('codeBlock');
  expect(documentText(html.messages[1]!.body)).toBe('2 < 3');
});

test('native JSON and JSONL batch media stay inside the selected folder and visible turns', async () => {
  const { conversation } = importConversation('# conversations\n## User\nA question');
  const manifest = strToU8(
    JSON.stringify([
      { messageId: 'm1', name: 'media-1.png', type: 'image/png' },
      { messageId: 'removed', name: 'media-2.png', type: 'image/png' },
      { messageId: 'm1', name: '../first/media-1.png', type: 'image/png' },
      { messageId: 'm1', name: 'media-3.jpg', type: 'image/jpeg' },
    ]),
  );
  const { items } = await readConversations([
    zip({
      'first/conversation.jsonl': writeConversation(conversation, 'jsonl'),
      'first/media.json': manifest,
      'first/media-1.png': png,
      'first/media-2.png': png,
      'first/media-3.jpg': png,
      'second/conversation.json': writeConversation(conversation, 'json'),
      'second/media.json': manifest,
    }),
  ]);
  expect(items.map((item) => item.conversation)).toEqual([conversation, conversation]);
  expect(items.map((item) => item.media?.length ?? 0)).toEqual([1, 0]);
});

test('portable views preserve headings, code, tables, formulas and references without executing markup', () => {
  const { conversation } = importConversation(
    [
      '# </title><script>payload</script>',
      '## User',
      'Compare',
      '## Assistant',
      '| Raw | Value |',
      '| --- | --- |',
      '| A | 3 |',
      '',
      '\\(x_1\\)',
      '',
      '~~~ts',
      '<img src="https://example.org/private">',
      '~~~',
    ].join('\n'),
  );
  conversation.messages[1]!.references = [{ title: 'Source', url: 'https://example.org/source' }];
  const html = utf8.decode(writeConversation(conversation, 'html'));
  expect(html).toContain('<table>');
  expect(html).toContain('href="#turn-m1"');
  expect(html).toContain('\\(x_1\\)');
  expect(html).toContain('href="https://example.org/source"');
  expect(html).not.toMatch(/<(script|img)\b/);
  expect(utf8.decode(writeConversation(conversation, 'md'))).toContain('| A | 3 |');
  expect(utf8.decode(writeConversation(conversation, 'txt'))).toContain('A\t3');
  const docx = unzipSync(writeConversation(conversation, 'docx'));
  const doc = utf8.decode(docx['word/document.xml']);
  expect(doc).toContain('<w:tbl>');
  expect(doc).toContain('&lt;img');
  expect(doc).toContain('https://example.org/source');
});

test('DeepSeek continues the last visible fragment and skips reasoning-only nodes', async () => {
  const source = {
    title: 'Roads',
    mapping: {
      root: { parent: null, message: null },
      pair: {
        parent: 'root',
        message: {
          model: 'deepseek-chat',
          inserted_at: '2025-01-01T08:00:00+08:00',
          fragments: [
            { type: 'REQUEST', content: 'Which road?' },
            { type: 'THINK', content: 'Private trace' },
            { type: 'RESPONSE', content: 'North' },
          ],
        },
      },
      trace: { parent: 'pair', message: { fragments: [{ type: 'THINK', content: 'Private plan' }] } },
      next: { parent: 'trace', message: { fragments: [{ type: 'REQUEST', content: 'Why?' }] } },
    },
  };
  const { items } = await readConversations([
    zip({ 'deepseek_data/conversations.json': strToU8(JSON.stringify([source])) }),
  ]);
  const { conversation } = items[0]!;
  expect(conversation.source).toBe('DeepSeek');
  expect(conversation.messages.map((m) => [documentText(m.body), m.parentId, m.generation?.sourceModelName])).toEqual([
    ['Which road?', undefined, undefined],
    ['North', 'm1', 'deepseek-chat'],
    ['Why?', 'm2', undefined],
  ]);
  expect(JSON.stringify(items)).not.toContain('Private');
});

test('Grok response links restore branch order and isolate unrelated export data', async () => {
  const item = {
    conversation: { title: 'Lakes', leaf_response_id: 'west' },
    responses: [
      {
        response: {
          _id: 'west',
          parent_response_id: 'ask',
          sender: 'ASSISTANT',
          message: 'West',
          model: 'model-A',
          thinking_trace: 'Private trace',
          web_search_results: [{ title: 'Map', url: 'https://example.org/map' }],
        },
      },
      { response: { _id: 'east', parent_response_id: 'ask', sender: 'assistant', message: 'East' } },
      {
        response: {
          _id: 'ask',
          sender: 'human',
          message: 'Which shore?',
          create_time: { $date: { $numberLong: '1700000000123' } },
        },
      },
    ],
  };
  const archive = {
    projects: [{ conversations: [{ ...item, conversation: { title: 'Private project' } }] }],
    conversations: [{ responses: [] }, item],
  };
  const { items, warnings } = await readConversations([
    zip({ 'ttl/30d/export_data/user/prod-grok-backend.json': strToU8(JSON.stringify(archive)) }),
  ]);
  expect(items).toHaveLength(1);
  const { conversation, currentId } = items[0]!;
  expect(conversation.source).toBe('Grok');
  expect(currentId).toBe('m2');
  expect(conversation.messages.map((m) => [documentText(m.body), m.parentId])).toEqual([
    ['Which shore?', undefined],
    ['West', 'm1'],
    ['East', 'm1'],
  ]);
  expect(conversation.messages[0]?.createdAt).toBe('2023-11-14T22:13:20.123Z');
  expect(conversation.messages[1]?.references?.[0]?.title).toBe('Map');
  expect(JSON.stringify(items)).not.toContain('Private');
  expect(warnings.length).toBeGreaterThan(0);
});

test('explicit Perplexity Markdown keeps apparent speaker headings in one answer', async () => {
  const file = new File(['# Summary\n## User\nExample\n## Assistant\nResponse'], 'answer.md');
  const { items } = await readConversations([file], { provider: 'perplexity' });
  const { conversation } = items[0]!;
  expect(conversation.source).toBe('Perplexity');
  expect(conversation.messages).toHaveLength(1);
  expect(conversation.participants[0]?.kind).toBe('agent');
  expect(conversation.messages[0]?.generation).toBeUndefined();
  expect(documentText(conversation.messages[0]!.body)).toContain('Example');
  expect((await readConversations([file])).items[0]?.conversation.source).toBe('Markdown');
});
