import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';

const roots = [
  ['overview', '/routes/subjects/-overview.tsx'],
  ['subject', '/features/pages/subject.tsx'],
  ['thread', '/threads/thread-reading.tsx'],
  ['knowledge', '/knowledge/private-page.tsx'],
  ['home', '/features/pages/home-route-view.tsx'],
  ['books', '/books/catalogue/route.tsx'],
  ['results', '/search/search.tsx'],
  ['catalogue', '/features/pages/home-catalogue.tsx'],
] as const;

const groups = {
  myRealmsNavigation: /\/community\/my-realms-navigation\.ts(?:\?|$)/,
  myRealmsLifetime: /\/community\/my-realms-lifetime\.ts(?:\?|$)/,
  myRealmsViews: /\/community\/(?:my-realms-(?:caller|page|native)|my-realms-current\/[^/?]+)\.tsx?(?:\?|$)/,
  myRealmsMembership: /\/community\/(?:realm-membership-lifetime|realm-membership-queries|realm-leave-recovery)\.tsx?(?:\?|$)/,
  sessionBrowserState: /\/session\/browser-state\.ts(?:\?|$)/,
  threadComposer: /\/threads\/composer\.tsx(?:\?|$)/,
  writePrompts: /\/threads\/write-prompts\.tsx(?:\?|$)/,
  portableWriting: /\/threads\/portable-writing(?:-controls|-preview)?\.tsx?(?:\?|$)/,
  writingMarkdown: /\/packages\/document\/src\/markdown\.ts(?:\?|$)/,
  markdownParser: /\/(?:markdown-it|prosemirror-markdown)\//,
  slider: /\/@base-ui\/react\/slider\//,
  catalogueReaders: /\/features\/catalogue\/[^/]+-reader\//,
  graphBrowser: /\/features\/pages\/graph-browser\//,
  presentationEditor: /\/features\/pages\/curate-view-editor\.tsx$/,
  candidateReview: /\/subject\/candidate-review\.tsx$/,
  privateDocument: /\/knowledge\/private-page\.tsx$/,
  discoverySlot: /\/knowledge\/discovery-panel\.tsx$/,
  preferredEditor: /\/editor\/preferred-rich-text-editor\.tsx$/,
  tiptap: /\/@tiptap\//,
  editor: /\/(@tiptap|prosemirror-[^/]+|packages\/editor)\//,
  typebox: /\/typebox\//,
  typeScriptParser: /\/typebox\/build\/type\/script\//,
  typeActions: /\/typebox\/build\/type\/(?:action|extends|engine)\//,
  typeConstructors: /\/typebox\/build\/type\/types\//,
  typeValue: /\/typebox\/build\/value\//,
  typeSchema: /\/typebox\/build\/schema\//,
  publishedDocument: /\/packages\/document\/src\/published-schema\.ts$/,
  document: /\/packages\/document\/src\//,
  rating: /\/kernel\/rating\/question-management-schemas\.ts$/,
  elysia: /\/elysia\//,
  definitions: /\/definitions\/.*\.json$/,
  fullRelease: /\/definitions\/release\/rezics\.json$/,
  display: /\/definitions\/release\/display\.json$/,
  insights: /\/reading-insights\/page\.tsx$/,
  reports: /\/moderation\/catalogue-reports-page\.tsx$/,
  catalogue: /\/features\/pages\/home-catalogue\.tsx$/,
};

/** Measure each static import closure without adding browser instrumentation to the production artifact. */
export function startupGraph(): Plugin {
  return {
    name: 'web-startup-graph',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'client') return;
      const compressed = new Map<string, number>();
      for (const entry of Object.values(bundle)) {
        if (entry.type !== 'chunk') continue;
        const root = entry.isEntry
          ? 'entry'
          : roots.find(([, suffix]) => entry.moduleIds.some((id) => id.endsWith(suffix)))?.[0];
        if (!root) continue;
        const files = new Set([entry.fileName]);
        const importers = new Set<string>();
        let bytes = 0;
        let gzip6 = 0;
        const modules: Record<string, number> = {};
        for (const file of files) {
          const chunk = bundle[file];
          if (chunk?.type !== 'chunk') continue;
          bytes += Buffer.byteLength(chunk.code);
          const size = compressed.get(file) ?? gzipSync(chunk.code, { level: 6 }).byteLength;
          compressed.set(file, size);
          gzip6 += size;
          for (const dependency of chunk.imports) files.add(dependency);
          for (const [id, part] of Object.entries(chunk.modules)) {
            if (root === 'entry' && part.renderedLength) {
              const imported = this.getModuleInfo(id)?.importedIds ?? [];
              for (const [name, test] of [
                ['document', groups.document],
                ['typebox', groups.typebox],
              ] as const) {
                if (!test.test(id) && imported.some((module) => test.test(module))) {
                  const file = id.match(/\/((?:apps|packages)\/[^?]+)(?:\?.*)?$/)?.[1];
                  if (file) importers.add(name + ' ' + file);
                }
              }
            }
            for (const [key, match] of Object.entries(groups)) {
              if (match.test(id)) modules[key] = (modules[key] ?? 0) + part.renderedLength;
            }
          }
        }
        if (importers.size) console.info('search-startup-importers', JSON.stringify([...importers].sort()));
        console.info(
          'search-startup-graph',
          JSON.stringify({ root, name: entry.fileName, files: files.size, bytes, gzip6, modules }),
        );
      }
    },
  };
}
