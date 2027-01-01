import { createHash, randomUUID } from 'node:crypto';
import { open, link, rename, rm, type FileHandle } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

const header = '{"format":"rezics-launcher-footprints","version":1}\n';
const maxBytes = 16 * 1024 * 1024;
const maxRecords = 50_000;

// Each part is a standalone Launcher file. Publish the user's destination last so an
// interrupted export cannot replace their previous file with an incomplete volume.
export async function exportFootprintVolumes(destination: string, replace: boolean, lines: AsyncIterable<string>) {
  const directory = dirname(destination);
  const prefix = `rezics-${randomUUID()}`;
  const manifest = prefix + '.manifest.json';
  const temporary = join(directory, prefix + '.tmp');
  const name = (volume: number) => (volume === 1 ? basename(destination) : `${prefix}-${volume}.jsonl`);
  let records = 0;
  let volumes = 1;
  let count = 0;
  let bytes = header.length;
  let buffer = header;
  let hash = createHash('sha256');
  let output = await open(temporary, 'wx', 0o600);
  let index: FileHandle | undefined;
  async function flush() {
    if (!buffer) return;
    hash.update(buffer);
    await output.writeFile(buffer);
    buffer = '';
  }
  try {
    const manifestFile = await open(join(directory, manifest), 'wx', 0o600);
    index = manifestFile;
    await index.writeFile('{"format":"rezics-footprint-volumes","version":1,"parts":[\n');
    const finish = async () => {
      await flush();
      await output.close();
      const part = { file: name(volumes), records: count, bytes, sha256: hash.digest('hex') };
      await manifestFile.writeFile((volumes > 1 ? ',\n' : '') + JSON.stringify(part));
    };
    for await (const line of lines) {
      if (line.length > 1024 || !line || line.includes('\n')) throw new Error('A local footprint is unreadable.');
      const size = Buffer.byteLength(line) + 1;
      if (count === maxRecords || bytes + size > maxBytes) {
        await finish();
        output = await open(join(directory, name(volumes + 1)), 'wx', 0o600);
        volumes++;
        count = 0;
        buffer = header;
        bytes = header.length;
        hash = createHash('sha256');
      }
      count++;
      records++;
      bytes += size;
      buffer += line + '\n';
      if (buffer.length >= 64 * 1024) await flush();
    }
    await finish();
    await index.writeFile(`\n],"records":${records}}\n`);
    await index.close();
    if (replace) await rename(temporary, destination);
    else await link(temporary, destination);
    return { manifest, volumes, records };
  } catch (error) {
    await output.close().catch(() => {});
    if (index) {
      await index.close().catch(() => {});
      await rm(join(directory, manifest), { force: true });
    }
    for (let i = 2; i <= volumes; i++) await rm(join(directory, name(i)), { force: true });
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
      throw new Error('There is already a file at the chosen footprints destination.');
    }
    throw error;
  } finally {
    await rm(temporary, { force: true });
  }
}
