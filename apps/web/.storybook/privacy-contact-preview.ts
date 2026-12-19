import type { Plugin } from 'vite';

export const privacyContactRoute = '/auth/privacy-contact';
const canvas = 'iframe.html?id=account-site-privacy-contact--public-preview&viewMode=story';
export const staticPrivacyContact = `/account/${canvas}`;

/** Route the Website link to the Auth story in local and published catalogues. */
export function privacyContactPreview(accountUrl: string): Plugin {
  const destination = accountUrl.startsWith('./') ? staticPrivacyContact : `${accountUrl.replace(/\/$/, '')}/${canvas}`;
  return {
    name: 'storybook:privacy-contact-preview',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (
          request.url?.split('?', 1)[0] !== privacyContactRoute ||
          (request.method !== 'GET' && request.method !== 'HEAD')
        ) {
          next();
          return;
        }
        response.writeHead(302, { location: destination }).end();
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: '_redirects',
        source: `${privacyContactRoute} ${staticPrivacyContact} 302\n`,
      });
    },
  };
}
