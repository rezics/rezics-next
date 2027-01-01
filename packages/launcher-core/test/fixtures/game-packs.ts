import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { ZipFile } from 'yazl';

export async function writeGamePack(file: string, files: Record<string, string>) {
  const zip = new ZipFile();
  for (const [name, data] of Object.entries(files)) zip.addBuffer(Buffer.from(data), name);
  zip.end();
  const bytes = await buffer(zip.outputStream);
  await writeFile(file, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { bytes, sha256 };
}

export const locale = {
  'sky/info.json': JSON.stringify({
    name: 'blue-sky',
    title: 'Blue sky',
    author: 'Player',
    version: '1.0.1',
    factorio_version: '2.0',
    dependencies: ['base >= 2.0.12'],
  }),
  'sky/locale/en/sky.cfg': '[item-name]\nblue-sky=Blue sky',
};
