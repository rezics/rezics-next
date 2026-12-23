import { version } from '../package.json';
import { local, type Target } from '@rezics/updater/client';

export const vaultUpdates: Target = {
  product: 'vault',
  version,
  store: local,
  async platform() {
    const os = import.meta.env.TAURI_ENV_PLATFORM;
    const arch = import.meta.env.TAURI_ENV_ARCH;
    if (!os || !arch) return 'unknown';
    return (os === 'darwin' ? 'macos' : os) + '-' + (arch === 'x86_64' ? 'x64' : arch === 'aarch64' ? 'arm64' : arch);
  },
  async open(url) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  },
};
