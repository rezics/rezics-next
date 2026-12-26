import { writeFile } from 'node:fs/promises';
import { satteri, type SatteriResolvedOptions } from '@astrojs/markdown-satteri';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { directory, groups } from './src/products';

const products = new URL(`${directory}/`, import.meta.url);

// Resolve links from the Markdown file before Starlight turns each page into a directory.
const productLinks: SatteriResolvedOptions['hastPlugins'][number] = ({ fileURL }) => ({
  name: 'product-links',
  element: {
    filter: ['a'],
    visit(node, context) {
      const href = node.properties.href;
      if (!fileURL || typeof href !== 'string' || !/\.md(?:[?#]|$)/.test(href)) return;
      const target = new URL(href, fileURL);
      if (!target.href.startsWith(products.href)) return;
      const path = target.pathname.slice(products.pathname.length - 1).replace(/\/index\.md$|\.md$/, '/');
      context.setProperty(node, 'href', path + target.search + target.hash);
    },
  },
});

export default defineConfig({
  site: 'https://docs.rezics.com',
  devToolbar: { enabled: false },
  markdown: { processor: satteri({ hastPlugins: [productLinks] }) },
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
      customCss: ['./src/handbook.css'],
      pagefind: process.env.NODE_ENV === 'production',
      pagination: false,
      markdown: { processedDirs: [directory] },
      sidebar: [
        { slug: 'index', label: 'All products' },
        ...groups.map(({ label, folder }) => ({
          label,
          collapsed: true,
          items: [{ autogenerate: { directory: `${directory}/${folder}` } }],
        })),
      ],
    }),
  ],
});
