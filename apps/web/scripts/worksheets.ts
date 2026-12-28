import { parseArgs } from 'node:util';
import { basename, resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { fileLimit } from '@rezics/definitions/research-table';
import { checks, checkFiles } from './worksheets/index';

import examples from './worksheets/samples.json';
const samples: Record<string, { input: string; comparison?: string; option?: string }> = examples;

async function main() {
  const {
    positionals: [key, ...paths],
    values,
  } = parseArgs({
    allowPositionals: true,
    options: { sample: { type: 'boolean' }, option: { type: 'string' }, save: { type: 'string' } },
  });
  if (!key) return Object.fromEntries(checks);
  const check = checks.get(key);
  if (!check) throw Error('Run without arguments to list checks');
  if (values.sample) {
    if (paths.length || values.save !== undefined || values.option !== undefined)
      throw Error('Select a sample or your own files');
    const sample = samples[key]!;
    const input = check.fields + (key === 'kits' ? ',' + sample.option : '') + '\n' + sample.input;
    const files = [new File([input], 'example.csv')];
    if (check.compare) files.push(new File([check.compare + '\n' + sample.comparison], 'comparison.csv'));
    const { findings, file } = await checkFiles(check, files, sample.option);
    return {
      sample: key,
      inputs: await Promise.all(files.map((f) => f.text())),
      option: sample.option,
      findings,
      delivery: file?.name,
    };
  }
  if (!paths.length) return check;
  if (paths.length !== (check.compare ? 2 : 1)) throw Error('Check the number of input files');
  const files = await Promise.all(
    paths.map(async (path) => {
      const input = Bun.file(resolve(path));
      if (input.size > fileLimit) throw Error('File exceeds 3 MiB');
      return new File([await input.slice(0, fileLimit + 1).arrayBuffer()], basename(path));
    }),
  );
  const { findings, file } = await checkFiles(check, files, values.option);
  if (values.save) {
    if (!file) throw Error('No delivery available. Review the report without --save.');
    await writeFile(values.save, file.text, { flag: 'wx', mode: 0o600 });
  }
  return { check: key, findings, delivery: file?.name, saved: values.save !== undefined };
}

try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  console.error(
    JSON.stringify({
      error: 'worksheet_incomplete',
      message:
        error instanceof Error && error.name === 'Error'
          ? error.message
          : 'Check the files, options and unused destination.',
    }),
  );
  process.exitCode = 1;
}
