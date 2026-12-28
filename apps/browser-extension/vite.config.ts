import { connectManifestKey } from '@rezics/account-sync/identity';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { extensionArtwork, extensionIcons } from '@rezics/brand-tools';
import app from './package.json';

const google = process.env.REZICS_GOOGLE_CLIENT_ID;
if (google && !/^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(google))
  throw new Error('Expected a Chrome extension OAuth client ID.');
const web = new URL(process.env.REZICS_WEB_ORIGIN || 'https://rezics.com');
if (
  web.href !== web.origin + '/' ||
  !(web.protocol === 'https:' || (web.protocol === 'http:' && web.hostname === '127.0.0.1'))
)
  throw new Error('Expected the REZICS HTTPS origin or HTTP loopback.');

export default defineConfig({
  base: './',
  define: {
    'import.meta.env.REZICS_WEB_ORIGIN': JSON.stringify(web.origin),
    'import.meta.env.GOOGLE_DOCS': JSON.stringify(!!google),
  },
  worker: { format: 'es' },
  build: { target: 'chrome138' },
  plugins: [
    tailwindcss(),
    {
      name: 'connect-manifest',
      async generateBundle() {
        const manifest = {
          manifest_version: 3,
          key: connectManifestKey,
          version: app.version,
          name: 'REZICS Connect',
          minimum_chrome_version: '138',
          description: 'Review and export conversations, clip passages and find related works on REZICS.',
          permissions: [
            'activeTab',
            'scripting',
            'storage',
            'contextMenus',
            'sidePanel',
            ...(google ? ['identity'] : []),
          ],
          optional_host_permissions: [
            web.protocol + '//' + web.hostname + '/*',
            ...(google ? ['https://www.googleapis.com/*'] : []),
          ],
          ...(google ? { oauth2: { client_id: google, scopes: ['https://www.googleapis.com/auth/drive.file'] } } : {}),
          icons: extensionIcons,
          action: { default_icon: extensionIcons, default_title: 'Open REZICS Connect' },
          options_ui: { page: 'index.html?workspace', open_in_tab: true },
          side_panel: { default_path: 'index.html' },
          background: { service_worker: 'background.js' },
          commands: { _execute_action: { suggested_key: { default: 'Alt+Shift+R' } } },
          content_security_policy: {
            extension_pages:
              "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' " +
              web.origin +
              (google ? ' https://www.googleapis.com' : ''),
          },
        };
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(manifest, null, 2) });
        for (const asset of await extensionArtwork('rezics')) this.emitFile(asset);
      },
    },
  ],
});
