import type { KernelClient } from '@rezics/client';
import { parseTypeDirectoryFrame, UI_LOCALES, type TypeDirectoryFrame } from '@rezics/composition';

export type DirectoryFrameRead =
  | { ok: true; frame: TypeDirectoryFrame }
  | { ok: false; reason: 'missing' | 'unavailable' };

/** Read the current directory frame with the same authority as the exact descriptor. */
export async function readDirectoryFrame(
  client: KernelClient,
  typeId: string,
  locale: string,
  signal?: AbortSignal,
): Promise<DirectoryFrameRead> {
  if (typeof typeId !== 'string' || !typeId.length || typeId.length > 4_194_304)
    return { ok: false, reason: 'missing' };
  const language = UI_LOCALES.find((entry) => entry === locale);
  if (!language) return { ok: false, reason: 'unavailable' };
  try {
    const { data, error, status } = await client.definitionTypes({ typeId }).frame.get({
      query: { locale: language },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (error || status !== 200) return { ok: false, reason: status === 404 ? 'missing' : 'unavailable' };
    const frame = parseTypeDirectoryFrame(data, typeId);
    return frame ? { ok: true, frame } : { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
