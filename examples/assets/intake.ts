// Only the files named by the operator are opened. Model resource URIs never reach the filesystem.
import { constants } from 'node:fs';
import { lstat, open, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compareDelivery, compareStl } from './delivery.ts';
import { read } from './project-read.ts';
import { selection } from './selection.ts';
import { checkedIntake } from './intake-review.ts';
import { readProfile } from '../../apps/web/src/features/asset-tools/particles/profile.ts';
import { draftAssetIntake, intakeLimits, intakePath, type IntakeFile } from '../../packages/distribution/src/intake.ts';

async function select(root: string, paths: string[]) {
  if (!paths.length || paths.length > intakeLimits.files || new Set(paths).size !== paths.length)
    throw new Error('Choose 1 to 64 different files.');
  const folder = resolve(root);
  if ((await realpath(folder)) !== folder || !(await lstat(folder)).isDirectory())
    throw new Error('Choose an original directory.');
  const files: IntakeFile[] = [];
  let total = 0;
  for (const path of paths) {
    const name = join(folder, intakePath(path));
    if ((await realpath(name)) !== name || !(await lstat(name)).isFile())
      throw new Error('Choose original files without links.');
    const input = await open(name, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await input.stat();
      if (!stat.isFile() || !stat.size || stat.size > intakeLimits.perFile || (total += stat.size) > intakeLimits.total)
        throw new Error('The selection is empty or exceeds the intake size limit.');
      const bytes = new Uint8Array(stat.size);
      for (let offset = 0; offset < bytes.length;) {
        const { bytesRead } = await input.read(bytes, offset, bytes.length - offset, offset);
        if (!bytesRead) throw new Error('File changed during inspection.');
        offset += bytesRead;
      }
      const after = await input.stat();
      if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs)
        throw new Error('File changed during inspection.');
      files.push({ path, bytes });
    } finally {
      await input.close();
    }
  }
  return files;
}

async function main() {
  const string = { type: 'string' } as const;
  const { values } = parseArgs({
    options: {
      root: string,
      file: { ...string, multiple: true },
      version: string,
      manifest: string,
      against: string,
      'compare-stl': { type: 'boolean' },
      'fail-on-issues': { type: 'boolean' },
      pack: string,
      'public-base': string,
      images: string,
      sha256: string,
      output: string,
    },
  });
  const { root, file, version, pack, images, output } = values;
  if (!root || !version)
    throw new Error('Use --root DIR --version VERSION with --manifest LIST.json or repeated --file PATH.');
  const paths = await selection(file, values.manifest);
  if (values.sha256 !== undefined && (paths.length !== 1 || !/^[a-f0-9]{64}$/.test(values.sha256)))
    throw new Error('Use --sha256 with one file and its reviewed lowercase SHA-256 digest.');
  if (
    images !== undefined &&
    images !== 'art' &&
    images !== 'texture' &&
    images !== 'sprite' &&
    images !== 'ui' &&
    images !== 'icon'
  )
    throw new Error('Choose art, texture, sprite, ui or icon for --images.');
  const files = await select(root, paths);
  const result = await draftAssetIntake(files, {
    version,
    pack,
    publicBase: values['public-base'],
    imageKind: images,
    particles: readProfile,
  });
  if (values.sha256 !== undefined && result.files[0]?.sha256 !== values.sha256)
    throw new Error('The selected file differs from the reviewed export.');
  const report = {
    ...checkedIntake(result),
    ...(values.against !== undefined && { comparison: await compareDelivery(await read(values.against), result) }),
    ...(values['compare-stl'] && { stl: compareStl(files) }),
  };
  const review = JSON.stringify(report, null, 2) + '\n';
  if (output === undefined) process.stdout.write(review);
  else await writeFile(output, review, { flag: 'wx', mode: 0o600 });
  if (values['fail-on-issues'] && (result.issues.length || report.comparison?.updates.length)) process.exitCode = 2;
}
await main();
