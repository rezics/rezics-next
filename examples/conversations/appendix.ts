import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseConversation } from '@rezics/document/conversation';
import { transcriptFile } from '../../apps/web/src/conversations/transcript-file.ts';
import { exchanges } from '../../apps/web/src/conversations/transcript-exchanges.ts';
import { capacity, readTable, writeTable } from '../../packages/definitions/src/research-table.ts';
import { read } from '../assets/project-read.ts';

// Write only explicitly selected turns. Keep prompt text in the reviewed TXT, once,
// even when several answers point to the same prompt.
const [input, which, ids, destination, ...extra] = process.argv.slice(2);
if (!input || !which || !ids || !destination || extra.length || !/^[1-9]\d*$/.test(which))
  throw new Error('Supply a native JSON file, conversation number, comma-separated message IDs and a new folder.');
const data = await read(input);
const conversation = parseConversation((Array.isArray(data) ? data : [data])[Number(which) - 1]);
const selection = { messageIds: ids.split(','), anonymous: true, edited: false, title: 'TXT' };
const file = transcriptFile(conversation, selection, {
  parent: 'Parent',
  reply: 'Reply to',
  omitted: 'omitted',
  excerpt: 'Excerpt',
  edited: 'Edited',
  spoiler: 'Spoiler',
});
const table = readTable(
  await Bun.file(new URL('../opportunities/ai-use.research-table.json', import.meta.url)).bytes(),
);
const positions = new Map(file.turns.map((turn, i) => [turn.source, i + 1]));
const name = 'excerpt-' + crypto.randomUUID() + '.txt';
for (const { answer, prompt, missing } of exchanges(conversation, file).rows) {
  if (!prompt && !missing) continue;
  if (table.rows.length === capacity) throw new Error('Select at most 200 answers.');
  const number = positions.get(answer.source)!;
  const question = prompt ? 'Prompt #' + positions.get(prompt.source)! : 'Prompt unavailable';
  table.rows.push({
    id: table.nextId++,
    title: 'Answer #' + number,
    source: name + ' · ' + question + ' · Answer #' + number,
    finding: '',
    year: null,
    status: 'queue',
  });
}
if (!table.rows.length) throw new Error('Choose an agent answer.');
const appendix = writeTable(table, false);
await mkdir(destination, { mode: 0o700 });
await writeFile(join(destination, name), file.text, { mode: 0o600, flag: 'wx' });
await writeFile(join(destination, 'ai-use.research-table.json'), appendix, { mode: 0o600, flag: 'wx' });
