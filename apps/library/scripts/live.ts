import { spawn } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { createServer, normalizePath, type Plugin } from 'vite';

/** Serve source modules only to the matching local debug host. The window keeps its ordinary app origin. */
export async function serveLibrary(probes: Plugin[] = []) {
  // Linked checkouts can live below .temp/worktrees. Deny scratch inside this checkout.
  const workspace = resolve(import.meta.dirname, '../../..');
  const rootPattern = normalizePath(workspace).replace(/[*?{}[\]()!+@]/g, '\\$&');
  const scratch = rootPattern + '/**/.temp/**';
  const port = randomInt(32000, 49000);
  const host = '127.0.0.1';
  const challenge = randomBytes(24).toString('hex');
  const proof = randomBytes(24).toString('hex');
  const nonce = randomBytes(24).toString('base64');
  const server = await createServer({
    root: resolve(import.meta.dirname, '..'),
    mode: 'development',
    define: { __REZICS_MOCK_LOGIN__: 'true' },
    html: { cspNonce: nonce },
    server: {
      host,
      port,
      strictPort: true,
      cors: false,
      open: false,
      ws: { protocol: 'ws', host, clientPort: port },
      fs: {
        strict: true,
        allow: [workspace],
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', scratch, '**/.vault/**'],
      },
      watch: { ignored: [scratch] },
    },
    plugins: [
      ...probes,
      react(),
      {
        name: 'library-dev-session',
        configureServer(vite) {
          vite.middlewares.use((request, response, next) => {
            if (request.headers['x-launcher-session'] !== challenge || request.method !== 'GET') {
              response.writeHead(404).end();
              return;
            }
            response.setHeader('x-launcher-proof', proof);
            next();
          });
        },
        transformIndexHtml: {
          order: 'pre',
          handler: (html) =>
            html.replace(
              "script-src 'self'; style-src 'self';",
              "script-src 'self' 'nonce-" +
                nonce +
                "'; style-src 'self' 'nonce-" +
                nonce +
                "'; connect-src 'self' ws://" +
                host +
                ':' +
                port +
                ';',
            ),
        },
      },
    ],
  });
  try {
    await server.listen();
  } catch (error) {
    await server.close();
    throw error;
  }
  return {
    env: { REZICS_LIBRARY_VITE: [port, challenge, proof].join(':') },
    async refresh(path: string) {
      const client = server.environments.client;
      const module = await client.moduleGraph.getModuleByUrl(path);
      if (!module) throw new Error('Module is not loaded in the renderer: ' + path);
      await client.reloadModule(module);
    },
    close: () => server.close(),
  };
}

if (import.meta.main) {
  const electron: string = createRequire(import.meta.url)('electron');
  const live = await serveLibrary();
  try {
    const inspect = process.argv.includes('--inspect-main');
    const child = spawn(
      electron,
      [
        ...(inspect ? ['--inspect=127.0.0.1:9229'] : []),
        '--user-data-dir=' + resolve(import.meta.dirname, '../.temp/live-profile'),
        '.',
        ...(inspect ? ['--open-devtools'] : []),
      ],
      { stdio: 'inherit', env: { ...process.env, ...live.env } },
    );
    const [status] = await once(child, 'exit');
    process.exitCode = typeof status === 'number' ? status : 1;
  } finally {
    await live.close();
  }
}
