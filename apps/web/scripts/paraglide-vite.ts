import { dirname, resolve, sep } from 'node:path';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import type { Plugin } from 'vite';
import { paraglideFileSystem } from '../../../scripts/paraglide-filesystem.ts';

export const catalogueLocaleModules = 'REZICS_WEB_CATALOGUE_LOCALE_MODULES';
const catalogueParaglideOutput = './.temp/catalogue-paraglide';
export const catalogueParaglideRuntime = './.temp/catalogue-paraglide-runtime';

/** Vite waits for every watchChange hook before it invalidates an edited module. Only
 * translation inputs should join Paraglide's queue while several locale files compile. */
export function appMessagePlugin(
  appRoot: string,
  options: Parameters<typeof paraglideVitePlugin>[0],
  rebuild?: (() => Promise<void> | undefined) | undefined,
) {
  const root = resolve(appRoot);
  const catalogue = resolve(root, 'messages');
  const messages = catalogue + sep;
  const project = resolve(root, options.project);
  const plugins = [paraglideVitePlugin({ fs: paraglideFileSystem(project), ...options })].flat();
  for (const plugin of plugins) {
    const onChange = plugin.watchChange;
    if (typeof onChange !== 'function') continue;
    plugin.watchChange = function (file, change) {
      if (rebuild) {
        // These apps use the inlang JSON plugin; cache files written under project.inlang are not inputs.
        if (
          file.startsWith(messages) ||
          file === resolve(project, 'settings.json') ||
          file.startsWith(project + sep + 'paraglide.config.')
        )
          return rebuild();
        return;
      }
      // Paraglide recompiles every locale for a catalogue edit. Its native queue keeps one
      // pending entry per watched path, including edits arriving during the current compile.
      if (file.startsWith(messages)) return onChange.call(this, catalogue, change);
      if (
        file === project ||
        file.startsWith(project + sep) ||
        file.startsWith(root + sep + 'paraglide.config.')
      ) {
        return onChange.call(this, file, change);
      }
    };
  }
  return plugins;
}

export function paraglideViteOptions(compact: boolean) {
  return {
    project: './project.inlang',
    outputStructure: compact ? ('locale-modules' as const) : ('message-modules' as const),
    ...(compact ? { outdir: catalogueParaglideOutput, emitTsDeclarations: false } : {}),
  };
}

export async function prepareCatalogueRuntime(appRoot: string): Promise<void> {
  // Keep public exports and relative imports intact, including the shared request locale.
  // Strip the generated comments before either Vite graph parses the catalogue.
  const root = resolve(appRoot, catalogueParaglideOutput);
  const files = [...new Bun.Glob('**/*.js').scanSync({ cwd: root })];
  await Bun.build({
    root,
    entrypoints: files.map((file) => resolve(root, file)),
    outdir: resolve(appRoot, catalogueParaglideRuntime),
    external: ['*'],
    minify: { whitespace: true, syntax: true },
  });
}

/** Resolve app imports to the same generated runtime from both Vite environments. */
export function catalogueParaglideImports(appRoot: string, generatedDirectory = catalogueParaglideRuntime): Plugin {
  const source = resolve(appRoot, 'src/paraglide');
  const output = resolve(appRoot, generatedDirectory);
  return {
    name: 'catalogue-paraglide-imports',
    enforce: 'pre',
    resolveId(id, importer) {
      if (!importer || !id.startsWith('.') || !id.includes('/paraglide/')) return;
      const path = resolve(dirname(importer), id);
      if (path.startsWith(source + sep))
        return this.resolve(output + path.slice(source.length), importer, { skipSelf: true });
    },
  };
}
