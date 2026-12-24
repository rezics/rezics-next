import { pathToFileURL } from 'node:url';
import { writeIcon } from '../packages/brand-tools/index.mjs';
export * from '../packages/brand-tools/index.mjs';

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [product, path, ...args] = process.argv.slice(2);
  if (!path)
    throw new Error(
      'Usage: node scripts/brand-icons.mjs product output [size] [--scale=0.6] [--background=#ffffff] [--ink=#ffffff]',
    );
  const size = args.length && !args[0].startsWith('--') ? Number(args.shift()) : undefined;
  const options = {};
  for (const arg of args) {
    const match = /^--(scale|background|ink)=(.+)$/.exec(arg);
    if (!match) throw new Error('Unknown icon option: ' + arg);
    options[match[1]] = match[1] === 'scale' ? Number(match[2]) : match[2];
  }
  await writeIcon(product, path, size, options);
}
