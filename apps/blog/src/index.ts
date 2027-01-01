import { buildBlog, createBlogHandler, loadBlogTheme, type BlogConfig } from '@rezics/blog-runtime';

const env = process.env;
const command = process.argv[2] ?? 'serve';
if (command !== 'serve' && command !== 'build') throw new Error('Use serve or build');
if (!env.REZICS_BLOG_PAGE_ID || !env.REZICS_BLOG_SITE_URL) {
  throw new Error('Set REZICS_BLOG_PAGE_ID and REZICS_BLOG_SITE_URL');
}
const config: BlogConfig = {
  pageId: env.REZICS_BLOG_PAGE_ID,
  siteUrl: env.REZICS_BLOG_SITE_URL,
  webUrl: env.REZICS_WEB_ORIGIN ?? 'https://rezics.com',
  apiUrl: env.REZICS_ORIGIN ?? 'https://api.rezics.com',
  ...(env.REZICS_BLOG_THEME && { theme: await loadBlogTheme(env.REZICS_BLOG_THEME) }),
};

if (command === 'build') {
  const output = env.REZICS_BLOG_OUTPUT ?? 'dist';
  const { articles, files } = await buildBlog(config, output);
  console.log(`Published ${articles} entries in ${files} files to ${output}`);
} else {
  const port = Number(env.PORT ?? '4100');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const server = Bun.serve({
    hostname: env.HOST ?? '127.0.0.1',
    port,
    development: false,
    fetch: createBlogHandler(config),
  });
  console.log(`Serving Blog on ${server.url.href}`);
}
