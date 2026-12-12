import type { LauncherOptions } from '@rezics/launcher-core';
import type { SafeStorage } from 'electron';

type AsyncStorage = Pick<
  SafeStorage,
  'isAsyncEncryptionAvailable' | 'encryptStringAsync' | 'decryptStringAsync' | 'getSelectedStorageBackend'
>;

const linuxBackends = new Set(['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6']);
const unavailable = 'Protected Minecraft storage is unavailable.';

// Constructed after app readiness. Delay OS key access until Minecraft accounts are first requested.
export function minecraftSecretStorage(storage: AsyncStorage, platform = process.platform) {
  function supported() {
    return (
      platform === 'win32' ||
      platform === 'darwin' ||
      (platform === 'linux' && linuxBackends.has(storage.getSelectedStorageBackend()))
    );
  }

  function protectedBytes(bytes: Buffer) {
    if (!Buffer.isBuffer(bytes) || bytes.length <= 3 || !supported()) return false;
    // Electron 45 may report a configured desktop backend while Chromium falls back to POSIX v10.
    // Only the Freedesktop secret service (v11) and Secret Portal (v12) are eligible on Linux.
    if (platform !== 'linux') return true;
    const provider = bytes.toString('latin1', 0, 3);
    return provider === 'v11' || provider === 'v12';
  }

  return {
    async isAvailable() {
      try {
        if (!(await storage.isAsyncEncryptionAvailable()) || !supported()) return false;
        return platform !== 'linux' || protectedBytes(await storage.encryptStringAsync('Minecraft storage check'));
      } catch {
        return false;
      }
    },
    async encrypt(plain: string) {
      try {
        if (supported()) {
          const bytes = await storage.encryptStringAsync(plain);
          if (protectedBytes(bytes) && !bytes.equals(Buffer.from(plain))) return bytes.toString('base64');
        }
      } catch {
        // Native errors may contain sensitive details.
      }
      throw new Error(unavailable);
    },
    async decrypt(encrypted: string) {
      try {
        const bytes = Buffer.from(encrypted, 'base64');
        if (bytes.toString('base64') === encrypted && protectedBytes(bytes)) {
          const decrypted = await storage.decryptStringAsync(bytes);
          if (
            typeof decrypted.result === 'string' &&
            decrypted.result &&
            !('isTemporarilyUnavailable' in decrypted && decrypted.isTemporarilyUnavailable)
          )
            return decrypted.result;
        }
      } catch {
        // The host preserves the original envelope and offers session-only sign-in.
      }
      throw new Error(unavailable);
    },
  } satisfies NonNullable<LauncherOptions['secretStorage']>;
}
