import { satteri, type SatteriResolvedOptions } from '@astrojs/markdown-satteri';
import starlight from '@astrojs/starlight';
import { pageTheme } from '@rezics/brand-tools/native-page';
import { defineConfig } from 'astro/config';
import { directory, documentLink, upstream } from './src/documents';
import cloudflare from './cloudflare.config';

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
  site: 'https://' + cloudflare.worker.domains[0],
  devToolbar: { enabled: false },
  markdown: { processor: satteri({ mdastPlugins: [documentTitle], hastPlugins: [documentLinks] }) },
  integrations: [
    starlight({
      title: 'REZICS Handbook',
      logo: { src: '../../packages/ui/brand/rezics.svg' },
      head: [{ tag: 'style', content: pageTheme('attribute') }],
      customCss: ['./src/handbook.css'],
      // Display embedded document and query examples as plain text.
      expressiveCode: { shiki: { langAlias: { painless: 'txt', markdown: 'txt', md: 'txt' } } },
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
      sidebar: [{ slug: 'index' }],
      routeMiddleware: './src/navigation.ts',
    }),
  ],
});
