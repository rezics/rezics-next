import type { BunPlugin } from 'bun';
import reylo from 'reylo/esbuild';

/** Bun.build expects source or a thrown error where esbuild also accepts diagnostic-only results. */
export function reyloBuild(): BunPlugin {
  const plugin = reylo();
  return {
    name: plugin.name,
    setup(build) {
      plugin.setup({
        onStart: (start) => build.onStart(start),
        onEnd: (end) => build.onEnd(end),
        onLoad(filter, load) {
          build.onLoad(filter, async ({ path }) => {
            const result = await load({ path });
            if (!result) return;
            if (result.errors?.length) throw new Error(result.errors.map(({ text }) => text).join('\n'));
            for (const warning of result.warnings ?? []) console.warn(warning.text);
            if (result.contents === undefined) throw new Error(`Reylo produced no source for ${path}`);
            return { contents: result.contents, loader: result.loader ?? 'js' };
          });
        },
      });
    },
  };
}
