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
