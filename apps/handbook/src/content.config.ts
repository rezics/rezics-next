import { docsSchema } from '@astrojs/starlight/schema';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { directory, groups } from './products';

export const collections = {
  docs: defineCollection({
    loader: glob({
      base: directory,
      pattern: ['index.md', ...groups.map(({ folder }) => `${folder}/*.md`)],
    }),
    schema: docsSchema(),
  }),
};
