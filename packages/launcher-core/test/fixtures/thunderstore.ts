import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { ZipFile } from 'yazl';

export async function writeThunderstoreArchive(
  root: string,
  pin: string,
  files: Record<string, string>,
  dependencies: string[] = [],
  overrides = {},
) {
  const file = join(root, pin + '.zip');
  const name = pin.split('-').at(-2);
  const version_number = pin.split('-').at(-1);
  const manifest = { name, version_number, dependencies, description: '', website_url: '', ...overrides };
  const zip = new ZipFile();
  zip.addBuffer(Buffer.from(JSON.stringify(manifest)), 'manifest.json');
  zip.addBuffer(Buffer.from('readme'), 'README.md');
  zip.addBuffer(Buffer.from('icon'), 'icon.png');
  for (const [path, content] of Object.entries(files)) zip.addBuffer(Buffer.from(content), path);
  zip.end();
  await writeFile(file, await buffer(zip.outputStream));
  return { pin, file };
}
