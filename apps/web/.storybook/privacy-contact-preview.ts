import type { Plugin } from 'vite';

const route = '/auth/privacy-contact';
const destination = '/iframe.html?id=account-site-privacy-contact--public-preview&viewMode=story';

/** Route the Website link to the Auth story in local and published catalogues. */
export function privacyContactPreview(): Plugin {
  return {
    name: 'storybook:privacy-contact-preview',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split('?', 1)[0] !== route || (request.method !== 'GET' && request.method !== 'HEAD')) {
          next();
          return;
        }
        response.writeHead(302, { location: destination }).end();
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_redirects', source: `${route} ${destination} 302\n` });
    },
  };
}
