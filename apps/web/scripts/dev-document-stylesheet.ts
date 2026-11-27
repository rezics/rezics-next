import { createHash } from 'node:crypto';
import { join } from 'node:path';
import onHeaders from 'on-headers';
import type { Connect, Plugin } from 'vite';

/** Share one compiled stylesheet between the initial document and its client-side hot updates. */
export function devDocumentStylesheet(appRoot: string): Plugin {
  const stylesheet = join(appRoot, 'src/styles.css');
  let fileName: string | undefined;
  return {
    name: 'dev-document-stylesheet',
    apply: 'serve',
    applyToEnvironment: ({ name, config }) => name === 'client' && config.experimental.bundledDev === true,
    transform(css, id) {
      if (id !== stylesheet) return;
      const digest = createHash('sha256').update(css).digest('hex').slice(0, 20);
      fileName = `assets/document-${digest}.css`;
      this.emitFile({ type: 'asset', fileName, source: css });
      return { code: `@import url("/${fileName}");`, map: { mappings: '' } };
    },
    configureServer(server) {
      if (!server.config.experimental.bundledDev) return;
      server.middlewares.use(
        devDocumentStylesheetHeaders(() =>
          fileName && server.environments.client.bundledDev?.memoryFiles.has(fileName) ? fileName : undefined,
        ),
      );
    },
  };
}

export function devDocumentStylesheetHeaders(emittedAsset: () => string | undefined): Connect.NextHandleFunction {
  return (request, response, next) => {
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      request.url?.startsWith('/assets/document-') &&
      request.url === `/${emittedAsset()}`
    ) {
      // The compiler names this asset from its exact bytes, including after a hot update.
      onHeaders(response, () => {
        if (
          response.statusCode === 200 &&
          /^text\/css(?:\s*;|$)/i.test(String(response.getHeader('Content-Type'))) &&
          !response.hasHeader('Cache-Control') &&
          !response.hasHeader('Set-Cookie')
        )
          response.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      });
    } else if (request.method === 'GET' && request.headers.accept?.includes('text/html')) {
      onHeaders(response, () => {
        if (response.statusCode !== 200 || !/^text\/html(?:\s*;|$)/i.test(String(response.getHeader('Content-Type'))))
          return;
        const file = emittedAsset();
        if (file) response.appendHeader('Link', `</${file}>; rel=preload; as=style`);
      });
    }
    next();
  };
}
