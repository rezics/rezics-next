import { bundleReader } from '@rezics/blog-runtime/bundle';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';

const output = await Bun.build({
  entrypoints: [join(import.meta.dir, 'index.ts')],
  target: 'bun',
  outdir: join(import.meta.dir, '../dist'),
  naming: 'rezics-blog.js',
  define: {
    __REZICS_BLOG_BROWSER__: JSON.stringify(await bundleReader()),
    'process.env.NODE_ENV': '"production"',
  },
});
if (!output.success || output.outputs.length !== 1)
  throw new Error('Could not bundle the CLI.', { cause: output.logs });
chmodSync(output.outputs[0]!.path, 0o755);
