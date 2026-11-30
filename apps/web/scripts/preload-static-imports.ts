import type { Plugin, ModulePreloadOptions } from 'vite';

type ResolvePreloads = NonNullable<ModulePreloadOptions['resolveDependencies']>;

/** A module has loaded its entire static import graph before it can call import(). */
export function omitLoadedModulePreloads(): Plugin {
  let imports = new Map<string, readonly string[]>();
  const closures = new Map<string, Set<string>>();
  const resolve: ResolvePreloads = (_url, dependencies, { hostId, hostType }) => {
    if (hostType !== 'js') return dependencies;
    let loaded = closures.get(hostId);
    if (!loaded) {
      const seen = new Set<string>();
      const visit = (file: string) => {
        if (seen.has(file)) return;
        seen.add(file);
        for (const dependency of imports.get(file) ?? []) visit(dependency);
      };
      visit(hostId);
      loaded = seen;
      closures.set(hostId, seen);
    }
    return dependencies.filter((file) => !loaded.has(file));
  };
  const resolveDependencies = Object.assign(resolve, {
    setStaticImports(graph: Map<string, readonly string[]>) {
      closures.clear();
      imports = graph;
    },
  });
  return {
    name: 'web-omit-loaded-module-preloads',
    apply: 'build',
    enforce: 'pre',
    config: () => ({ environments: { client: { build: { modulePreload: { resolveDependencies } } } } }),
    augmentChunkHash(chunk) {
      if (this.environment.name === 'client' && chunk.dynamicImports.length) return 'web-static-preloads-v1';
    },
    generateBundle: {
      order: 'pre',
      handler(_options, bundle) {
        if (this.environment.name !== 'client') return;
        // Start may resolve its client config in a different plugin instance.
        const config = this.environment.config.build.modulePreload;
        if (!config) return;
        const resolver = config.resolveDependencies as Partial<typeof resolveDependencies> | undefined;
        if (!resolver?.setStaticImports) return;
        const graph = new Map<string, readonly string[]>();
        for (const chunk of Object.values(bundle)) {
          if (chunk.type === 'chunk') graph.set(chunk.fileName, chunk.imports);
        }
        resolver.setStaticImports(graph);
      },
    },
  };
}
