import { localBytes } from '../local-file.ts';

let remaining = 32 * 1024 ** 2;
export async function read(path: string): Promise<unknown> {
  const bytes = await localBytes(path, Math.min(8 * 1024 ** 2, remaining));
  remaining -= bytes.length;
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('Expected a UTF-8 JSON document.');
  }
}
