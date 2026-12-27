import { writeFile } from 'node:fs/promises';
import { satteri, type SatteriResolvedOptions } from '@astrojs/markdown-satteri';
import starlight from '@astrojs/starlight';
import { pageTheme } from '@rezics/brand-tools/native-page';
import { defineConfig } from 'astro/config';
import { directory, documentLink, upstream } from './src/documents';
import { products } from './src/products';

// A repository title supplies Starlight's H1. Leave headings in code examples and later sections alone.
const documentTitle: SatteriResolvedOptions['mdastPlugins'][number] = ({ source }) => {
  if (!/^# /m.test(source)) return;
  let first = true;
  return {
    name: 'document-title',
    heading(node, context) {
      if (!first || node.depth !== 1) return;
      context.removeNode(node);
      first = false;
    },
  };
};

const documentLinks: SatteriResolvedOptions['hastPlugins'][number] = ({ fileURL }) => ({
  name: 'document-links',
  element: {
    filter: ['a'],
    visit(node, context) {
      const href = node.properties.href;
      if (!fileURL || typeof href !== 'string') return;
      const url = documentLink(href, fileURL);
      if (url) context.setProperty(node, 'href', url);
    },
  },
});

export default defineConfig({
  site: 'https://docs.rezics.com',
  devToolbar: { enabled: false },
  markdown: { processor: satteri({ mdastPlugins: [documentTitle], hastPlugins: [documentLinks] }) },
  integrations: [
    {
      name: 'handbook-canonical-urls',
      hooks: {
        // Keep permanent redirects for extensionless document links. Assets use their original URLs.
        'astro:build:done': async ({ pages, dir }) => {
          const redirects = pages
            .map(({ pathname }) => pathname.replace(/^\/|\/$/g, ''))
            .filter((path) => path && path !== '404' && !path.includes('.'))
            .map((path) => `/${path} /${path}/ 308`);
          await writeFile(new URL('_redirects', dir), redirects.join('\n') + '\n');
        },
      },
    },
    starlight({
      title: 'REZICS Handbook',
      logo: { src: '../../packages/ui/brand/rezics.svg' },
      head: [{ tag: 'style', content: pageTheme('attribute') }],
      customCss: ['./src/handbook.css'],
      // Display embedded document and query examples as plain text.
      expressiveCode: { shiki: { langAlias: { painless: 'txt', markdown: 'txt' } } },
      // Keep concise guides discoverable alongside long engineering contracts.
      pagefind: process.env.NODE_ENV === 'production' && { ranking: { pageLength: 0.65, termFrequency: 0.8 } },
      pagination: false,
      markdown: { processedDirs: [directory] },
      social: [{ icon: 'github', label: 'REZICS on GitHub', href: upstream }],
      components: {
        PageTitle: './src/Title.astro',
        MarkdownContent: './src/Article.astro',
        EditLink: './src/Source.astro',
      },
      sidebar: [
        { slug: 'index', label: 'Handbook' },
        { slug: 'engineering', label: 'Engineering reference' },
        {
          label: 'Product model and scope',
          collapsed: true,
          items: [
            'engineering/overview',
            'engineering/product-model',
            'engineering/journeys',
            'engineering/scope',
            'engineering/entity-analysis',
            'engineering/benchmarks',
            'engineering/book-discovery',
          ],
        },
        {
          label: 'Architecture and scale',
          collapsed: true,
          items: [
            'engineering/architecture',
            'engineering/architecture/services',
            'engineering/architecture/modules',
            'engineering/areas',
            'engineering/areas/performance',
            'engineering/areas/performance/operations',
            'engineering/development/performance',
          ],
        },
        {
          label: 'Development',
          collapsed: true,
          items: [
            'engineering/contributing',
            'engineering/development',
            'engineering/development/documentation',
            'engineering/development/local-stack',
            'engineering/development/feature-design',
            'engineering/development/verification',
            'engineering/development/release',
            'engineering/research',
          ],
        },
        ...products.map((group) => ({ collapsed: true, ...group })),
      ],
    }),
  ],
});
