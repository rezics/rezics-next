import type { KernelClient } from '@rezics/client';
import { moderationDirectoryPage, type ModerationDirectoryPage } from './directory';
import { nativeModerationDirectory } from './native-directory';

type DirectoryRead = (signal: AbortSignal) => Promise<ModerationDirectoryPage>;

/** Staff checks the first page only. The caller owns the deadline for this read or the whole review. */
export async function readInitialModerationDirectory(
  client: KernelClient,
  authorization: string,
  run: (read: DirectoryRead) => Promise<ModerationDirectoryPage>,
): Promise<ModerationDirectoryPage> {
  const page = await run((signal) => nativeModerationDirectory(client, authorization, signal)({ limit: 20 }));
  return moderationDirectoryPage(page);
}
