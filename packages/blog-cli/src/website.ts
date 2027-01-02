import { watch } from 'node:fs';
import { resolve } from 'node:path';
import { type PublisherPage, type PublishedSummary, matchesPageFilter, pageFilterGroups } from '@rezics/blog';
import { type BlogConfig, type BlogSource, buildBlog, createBlogHandler, loadBlogTheme } from '@rezics/blog-runtime';
import { documentTextWithoutSpoilers, hasDocumentContent } from '@rezics/document';
import { draft } from './documents.ts';
import { classification as localFields, headers } from './classification.ts';
import { digest, folder, json, project, projectFile, save, slugs, source, type Project } from './project.ts';
import { linked } from './session.ts';

function localId(value: string) {
  const hex = digest(value);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Index metadata once. Read bodies one at a time, refusing a mixed export if a source changed. */
function localSource(config: Project, preview: boolean): BlogSource {
  if (!preview && (!config.settings.blogEnabled || config.settings.visibility !== 'public'))
    throw new Error('Local export requires an enabled, public Blog in blog.json.');
  const pageId = localId(config.siteUrl);
  const cutoff = Date.now();
  const classification = localFields(
    headers((meta) => preview || (!meta.draft && Date.parse(meta.date) <= cutoff)),
    undefined,
    (field, label) => localId(json([pageId, field, label])),
  );
  const records = new Map<string, { summary: PublishedSummary; hash: string }>();
  for (const slug of slugs()) {
    const item = source(slug);
    if (!preview && (item.meta.draft || Date.parse(item.meta.date) > cutoff)) continue;
    const { body, subjectIds, licence, ...metadata } = draft(item, classification);
    if (!preview && !hasDocumentContent(body)) throw new Error(`${slug} needs content before publication.`);
    records.set(slug, {
      hash: item.digest,
      summary: {
        ...metadata,
        pageId,
        slug,
        kind: item.meta.kind,
        language: item.meta.language,
        articleId: localId(json([pageId, slug])),
        revisionId: localId(item.digest),
        authorId: null,
        publishedAt: item.meta.date,
        updatedAt: item.meta.date,
        visibility: 'public',
      },
    });
  }
  const summaries = [...records.values()]
    .map((r) => r.summary)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || a.slug.localeCompare(b.slug));
  const stamp = digest(json([config, summaries]));
  const page: PublisherPage = {
    ...config.settings,
    id: pageId,
    versionId: localId(stamp),
    visibility: 'public',
    blogEnabled: true,
    classification,
    theme: config.theme,
    commentsEnabled: false,
  };
  function article(summary: PublishedSummary) {
    const item = source(summary.slug);
    if (item.digest !== records.get(item.slug)?.hash) throw new Error('Sources changed. Retry the build.');
    return { ...summary, ...draft(item, classification) };
  }
  // The runtime repeats its first public read before installing output.
  let started = false;
  function verifySource() {
    if (json(project()) !== json(config)) throw new Error('Blog settings changed. Retry the build.');
    let seen = 0;
    for (const slug of slugs()) {
      const item = source(slug);
      if (item.meta.draft || Date.parse(item.meta.date) > cutoff) continue;
      if (records.get(slug)?.hash !== item.digest) throw new Error('Sources changed. Retry the build.');
      seen++;
    }
    if (seen !== records.size) throw new Error('Entries were withdrawn. Retry the build.');
  }
  return {
    async entries(query, signal) {
      signal?.throwIfAborted();
      if (!preview && !query.cursor) {
        if (started) verifySource();
        started = true;
      }
      const groups = pageFilterGroups(classification, query);
      const start = Number(query.cursor ?? 0);
      const limit = Number(query.limit ?? 20);
      if (!Number.isSafeInteger(start) || start < 0 || !groups) throw new Error('Invalid local selection.');
      const text = query.query?.toLowerCase();
      const filtered =
        query.kind || query.language || query.month || query.filters || text
          ? summaries.filter(
              (s) =>
                (!query.kind || s.kind === query.kind) &&
                (!query.language || s.language === query.language) &&
                (!query.month || s.publishedAt.startsWith(query.month)) &&
                matchesPageFilter(s.filing.choices, groups) &&
                (!text ||
                  s.title.toLowerCase().includes(text) ||
                  s.summary.toLowerCase().includes(text) ||
                  documentTextWithoutSpoilers(article(s).body).toLowerCase().includes(text)),
            )
          : summaries;
      const items = filtered.slice(start, start + limit);
      const next = start + limit < filtered.length ? String(start + limit) : null;
      return { op: 'entries', page, items, stamp, next };
    },
    async entry(query, signal) {
      signal?.throwIfAborted();
      const record = records.get(query.slug);
      return record ? { op: 'entry', page, article: article(record.summary), stamp } : null;
    },
  };
}

function options(config: Project, local: boolean, preview: boolean): BlogConfig {
  const { siteUrl, webUrl } = config;
  if (local) return { siteUrl, webUrl, local, source: localSource(config, preview), pageId: localId(siteUrl) };
  const target = linked();
  return { siteUrl, webUrl, apiUrl: target.api, pageId: target.pageId };
}

export function scaffold() {
  save(
    'theme.js',
    `// Loaded only when you explicitly pass --theme ./theme.js.
export default ({ defineBlogTheme, BlogView, createElement }) => defineBlogTheme({
  name: 'Bookplate',
  css: '.bookplate { border-block-start: .45rem solid #226452 }',
  View(props) {
    return createElement('div', { className: 'bookplate' }, createElement(BlogView, props));
  },
});
`,
  );
}

export async function serve(config: Project, connected: boolean, port: number, themePath?: string) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Use a port between 1 and 65535.');
  const theme = themePath ? await loadBlogTheme(themePath) : undefined;
  const base = `http://127.0.0.1:${port}`;
  function handler(settings: Project) {
    return createBlogHandler({ ...options(settings, !connected, true), siteUrl: base, ...(theme && { theme }) });
  }
  let current = handler(config);
  let dirty = false;
  Bun.serve({
    hostname: '127.0.0.1',
    port,
    development: false,
    async fetch(request) {
      if (new URL(request.url).origin !== base) return new Response(null, { status: 403 });
      if (dirty) {
        try {
          current = handler(project());
          dirty = false;
        } catch (error) {
          console.error(error instanceof Error ? error.message : 'Invalid source');
          return new Response('Check your source files and reload.', { status: 422 });
        }
      }
      return current(request);
    },
  });
  if (!connected) {
    watch(folder, () => {
      dirty = true;
    });
    watch('.', (_, path) => {
      if (path === projectFile) dirty = true;
    });
  }
  console.log(base, connected ? 'Connected preview' : 'Local preview including drafts');
}

export async function build(config: Project, local: boolean, themePath?: string, deploy?: string[]) {
  if (deploy && new URL(config.siteUrl).protocol !== 'https:')
    throw new Error('Set the HTTPS deployment URL in blog.json.');
  const theme = themePath ? await loadBlogTheme(themePath) : undefined;
  const result = await buildBlog({ ...options(config, local, false), ...(theme && { theme }) }, resolve('dist'));
  console.log(`Built ${result.files} files for ${result.articles} entries in dist/.`);
  if (deploy) {
    const env: NodeJS.ProcessEnv = { ...process.env, REZICS_BLOG_OUTPUT: resolve('dist') };
    delete env.REZICS_ACCESS_TOKEN;
    delete env.REZICS_AGENT_SESSION;
    delete env.REZICS_AGENT_PUBLISHER_KEY_FILE;
    const code = await Bun.spawn(deploy, { env, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' }).exited;
    if (code !== 0) throw new Error(`Deployment command exited with ${code}.`);
  }
}
