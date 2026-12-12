import { expect, mock, test } from 'bun:test';
import type { SafeStorage } from 'electron';
import { minecraftSecretStorage } from './minecraft-secret-storage';

type Backend = ReturnType<SafeStorage['getSelectedStorageBackend']>;

function fixture() {
  let backend: Backend = 'gnome_libsecret';
  let tag = 'v11';
  const storage = {
    isAsyncEncryptionAvailable: mock(async () => true),
    getSelectedStorageBackend: mock(() => backend),
    encryptStringAsync: mock(async (_value: string) => Buffer.from(tag + '-opaque-test-bytes')),
    decryptStringAsync: mock(async (_bytes: Buffer) => ({ result: 'fixture account', shouldReEncrypt: true })),
  };
  return {
    storage,
    setBackend: (next: Backend) => {
      backend = next;
    },
    setTag: (next: string) => {
      tag = next;
    },
  };
}

test('constructing the desktop adapter is lazy and only asynchronous OS calls handle the envelope', async () => {
  for (const platform of ['win32', 'darwin'] as const) {
    const { storage, setTag } = fixture();
    setTag('v10');
    const adapter = minecraftSecretStorage(storage, platform);
    expect(storage.isAsyncEncryptionAvailable).not.toHaveBeenCalled();
    expect(await adapter.isAvailable()).toBe(true);
    const encrypted = await adapter.encrypt('fixture account');
    expect(encrypted).toBe(Buffer.from('v10-opaque-test-bytes').toString('base64'));
    expect(await adapter.decrypt(encrypted)).toBe('fixture account');
    expect(storage.decryptStringAsync).toHaveBeenCalledWith(Buffer.from('v10-opaque-test-bytes'));
    expect(storage.encryptStringAsync).toHaveBeenCalledTimes(1);
    expect(storage.getSelectedStorageBackend).not.toHaveBeenCalled();
  }
});

test('Linux refuses basic text and unknown backends before sending any account data to the provider', async () => {
  for (const backend of ['basic_text', 'unknown'] as const) {
    const { storage, setBackend } = fixture();
    setBackend(backend);
    const adapter = minecraftSecretStorage(storage, 'linux');
    expect(await adapter.isAvailable()).toBe(false);
    await expect(adapter.encrypt('not persisted')).rejects.toThrow('unavailable');
    await expect(adapter.decrypt(Buffer.from('v11-opaque-test-bytes').toString('base64'))).rejects.toThrow(
      'unavailable',
    );
    expect(storage.encryptStringAsync).not.toHaveBeenCalled();
    expect(storage.decryptStringAsync).not.toHaveBeenCalled();
  }
});

test('Linux checks the actual provider even when Electron reports an available desktop keyring', async () => {
  const { storage, setTag, setBackend } = fixture();
  const adapter = minecraftSecretStorage(storage, 'linux');
  for (const tag of ['v10', 'v99']) {
    setTag(tag);
    expect(await adapter.isAvailable()).toBe(false);
    await expect(adapter.decrypt(Buffer.from(tag + '-fallback').toString('base64'))).rejects.toThrow('unavailable');
    expect(storage.decryptStringAsync).not.toHaveBeenCalled();
  }
  for (const backend of ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'] as const) {
    setBackend(backend);
    for (const tag of ['v11', 'v12']) {
      setTag(tag);
      expect(await adapter.isAvailable()).toBe(true);
      expect(await adapter.decrypt(await adapter.encrypt('fixture account'))).toBe('fixture account');
    }
  }
  setTag('v10');
  await expect(adapter.encrypt('fixture account')).rejects.toThrow('unavailable');
  setBackend('basic_text');
  await expect(adapter.encrypt('fixture account')).rejects.toThrow('unavailable');
});

test('invalid bytes, temporary unavailability and OS failures give sanitized errors', async () => {
  const { storage } = fixture();
  const adapter = minecraftSecretStorage(storage, 'win32');
  storage.isAsyncEncryptionAvailable.mockRejectedValueOnce(new Error('sensitive native error'));
  expect(await adapter.isAvailable()).toBe(false);
  storage.isAsyncEncryptionAvailable.mockResolvedValueOnce(false);
  expect(await adapter.isAvailable()).toBe(false);
  const error = 'Protected Minecraft storage is unavailable.';
  const encoded = Buffer.from('opaque-bytes').toString('base64');
  await expect(adapter.decrypt(encoded + '!')).rejects.toThrow(error);
  expect(storage.decryptStringAsync).not.toHaveBeenCalled();
  storage.encryptStringAsync.mockRejectedValueOnce(new Error('sensitive native error'));
  await expect(adapter.encrypt('fixture account')).rejects.toThrow(error);
  storage.encryptStringAsync.mockResolvedValueOnce(Buffer.from('fixture account'));
  await expect(adapter.encrypt('fixture account')).rejects.toThrow(error);
  storage.decryptStringAsync.mockRejectedValueOnce(new Error('sensitive native error'));
  await expect(adapter.decrypt(encoded)).rejects.toThrow(error);
  const temporary = { result: 'ignore', shouldReEncrypt: false, isTemporarilyUnavailable: true };
  storage.decryptStringAsync.mockResolvedValueOnce(temporary);
  await expect(adapter.decrypt(encoded)).rejects.toThrow(error);
});
