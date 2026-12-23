import { version } from '../package.json';
import type { Target, Preferences } from '@rezics/updater/client';

export const browserUpdates: Target = {
  product: 'browser',
  version,
  store: {
    async read(key) {
      return (await chrome.storage.local.get<Record<string, Preferences>>(key))[key];
    },
    async write(key, value) {
      await chrome.storage.local.set({ [key]: value });
    },
  },
  async platform() {
    const { os, arch } = await chrome.runtime.getPlatformInfo();
    const system = os === 'win' ? 'windows' : os === 'mac' ? 'macos' : os;
    return system + '-' + (arch === 'x86-64' ? 'x64' : arch);
  },
  open: (url) => chrome.tabs.create({ url }),
};
