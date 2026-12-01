import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serveStorybook } from './screenshots';

const { values } = parseArgs({ options: { port: { type: 'string', default: '6006' } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Choose a port from 1 to 65535.');

const directory = resolve(
  process.env.STORYBOOK_OUTPUT_DIR ?? resolve(import.meta.dir, '../../../.temp/visual-review/site'),
);
const storyId = 'route-review--application-route';
const index = Bun.file(resolve(directory, 'index.json'));
if (!(await index.exists())) throw new Error('Build the visual review gallery before serving it.');
if ((await index.json()).entries?.[storyId]?.type !== 'story') {
  throw new Error(`The gallery index is missing ${storyId}. Rebuild the gallery before serving it.`);
}

const site = serveStorybook(directory, port);
console.log(`Open http://127.0.0.1:${site.port}/?path=/story/${storyId}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void site.close());
