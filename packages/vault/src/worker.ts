import init, { vault_request } from '../core/pkg/vault_core.js';

let ready: Promise<unknown> | undefined;
globalThis.onmessage = async ({ data }: MessageEvent<{ id: number; request: string }>) => {
  const { id, request } = data;
  try {
    await (ready ??= init());
    globalThis.postMessage({ id, result: vault_request(request) });
  } catch (reason) {
    globalThis.postMessage({
      id,
      error: typeof reason === 'string' ? reason : 'Vault could not run the local crypto module.',
    });
  }
};
