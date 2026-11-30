import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { ViteDevServer } from 'vite';

/** Every compiler pass reads the entire project. Edits received during a pass need one more complete pass. */
export function catalogueRebuildQueue(compile: (signal: AbortSignal) => Promise<void>, debounce = 100) {
  const lifetime = new AbortController();
  let pending: Promise<void> | undefined;
  let dirty = false;
  return {
    change() {
      if (lifetime.signal.aborted) return;
      dirty = true;
      pending ??= (async () => {
        try {
          while (dirty && !lifetime.signal.aborted) {
            await delay(debounce, undefined, { signal: lifetime.signal });
            dirty = false;
            await compile(lifetime.signal);
          }
        } catch (error) {
          if (!lifetime.signal.aborted) throw error;
        } finally {
          pending = undefined;
        }
      })();
      return pending;
    },
    close() {
      lifetime.abort();
      return pending;
    },
  };
}

/** Use the installed CLI off the preview's HTTP thread. Its project config still supplies URL and cookie strategy. */
export function storyCatalogueRebuild(root: string, outdir: string) {
  let server: ViteDevServer | undefined;
  let failed = false;
  const queue = catalogueRebuildQueue(async (signal) => {
    const args = [
      resolve(root, 'node_modules/.bin/paraglide-js'),
      'compile',
      '--project',
      './project.inlang',
      '--outdir',
      outdir,
      '--output-structure',
      'locale-modules',
      '--no-emit-ts-declarations',
      // Seed existing output hashes so a change to one language only republishes the affected modules.
      '--clean-outdir',
      '--is-server',
      "import.meta.env?.SSR ?? typeof window === 'undefined'",
    ];
    try {
      await new Promise<void>((accept, reject) => {
        const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });
        const stop = () => child.kill('SIGTERM');
        signal.addEventListener('abort', stop, { once: true });
        child.once('error', reject);
        child.once('close', (code) => {
          signal.removeEventListener('abort', stop);
          if (code === 0 || signal.aborted) accept();
          else reject(new Error(`Storybook catalogue compilation failed in ${root} (exit ${code}).`));
        });
      });
      if (failed && !signal.aborted) server?.ws.send({ type: 'full-reload' });
      failed = false;
    } catch (error) {
      if (signal.aborted) return;
      failed = true;
      const message = error instanceof Error ? error.message : String(error);
      server?.config.logger.error(message);
      server?.ws.send({ type: 'error', err: { message, stack: '', plugin: 'storybook-catalogue' } });
    }
  });
  return {
    change: queue.change,
    plugin: {
      name: 'storybook-catalogue-rebuild',
      configureServer(value: ViteDevServer) {
        server = value;
        value.httpServer?.once('close', queue.close);
      },
      closeBundle: queue.close,
    },
  };
}
