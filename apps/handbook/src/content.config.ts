import { readFileSync } from 'node:fs';
import { docsSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { directory, pages, sourceURL } from './documents';

export const collections = {
  docs: defineCollection({
    loader: glob({
      base: directory,
      pattern: [...pages.keys()],
      generateId({ entry, base, data }) {
        if (!data.title) {
          const heading = readFileSync(new URL(entry, base), 'utf8').split('\n', 1)[0];
          if (!heading?.startsWith('# ')) throw new Error(`Add a document title to ${entry}`);
          data.title = heading.slice(2).replaceAll('`', '').trim();
        }
        data.editUrl = sourceURL(entry);
        if (
          entry.startsWith('docs/search/proposals/') ||
          entry.endsWith('.capabilities.md') ||
          entry === 'docs/development/continuous-improvement.md'
        )
          data.pagefind = false;
        return pages.get(entry)!;
      },
    }),
    schema: docsSchema(),
  }),
};
