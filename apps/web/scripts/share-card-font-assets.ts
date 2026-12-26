import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';

const moduleId = 'virtual:share-card-fonts';
const sources = {
  simplified: '@fontsource/noto-serif-sc/files/noto-serif-sc-chinese-simplified-400-normal.woff2',
  traditional: '@fontsource/noto-serif-tc/files/noto-serif-tc-chinese-traditional-400-normal.woff2',
  japanese: '@fontsource/noto-serif-jp/files/noto-serif-jp-japanese-400-normal.woff2',
  korean: '@fontsource/noto-serif-kr/files/noto-serif-kr-korean-400-normal.woff2',
};

/** Emit the renderer fonts into the same static asset directory as the browser build. */
export function shareCardFontAssets(): Plugin {
  const resolve = createRequire(import.meta.url).resolve;
  const fonts = Object.entries(sources).map(([name, source]) => {
    const bytes = readFileSync(resolve(source));
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    return { name, bytes, fileName: `assets/share-font-${name}-${hash}.woff2` };
  });
  const byUrl = new Map(fonts.map((font) => [`/${font.fileName}`, font.bytes]));
  const urls = Object.fromEntries(fonts.map(({ name, fileName }) => [name, `/${fileName}`]));

  return {
    name: 'share-card-font-assets',
    resolveId(id) {
      if (id === moduleId) return `\0${moduleId}`;
    },
    load(id) {
      if (id === `\0${moduleId}`) return `export default ${JSON.stringify(urls)};`;
    },
    generateBundle() {
      if (this.environment.name !== 'client') return;
      for (const { bytes, fileName } of fonts) this.emitFile({ type: 'asset', fileName, source: bytes });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const bytes = byUrl.get(request.url?.split('?', 1)[0] ?? '');
        if (!bytes || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
        response.setHeader('content-type', 'font/woff2');
        response.setHeader('content-length', bytes.byteLength);
        response.end(request.method === 'HEAD' ? undefined : bytes);
      });
    },
  };
}
