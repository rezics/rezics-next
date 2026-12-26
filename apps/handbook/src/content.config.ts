import { readFileSync } from 'node:fs';
import { docsSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { referenceKind, directory, pages, sourceURL } from './documents';

export const collections = {
  docs: defineCollection({
    loader: glob({
      base: directory,
      pattern: [...pages.keys()],
      generateId({ entry, base, data }) {
        const id = pages.get(entry)!;
        if (!data.title) {
          const source = readFileSync(new URL(entry, base), 'utf8');
          const title = source.match(/^# (.+)$/m)?.[1];
          if (!title) throw new Error(`Add a document title to ${entry}`);
          data.title = title.replaceAll('`', '').trim();
        }
        data.editUrl = sourceURL(entry);
        const kind = referenceKind(id);
        if (kind && kind !== 'measurements') {
          data.pagefind = false;
          data.head = [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, follow' } }];
        }
        return id;
      },
    }),
    schema: docsSchema(),
  }),
};
