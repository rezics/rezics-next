import type { MinecraftFolder, ResolvedLibrary } from '@xmcl/core';
import { installResolvedLibrariesTask } from '@xmcl/installer';
import type { MinecraftDownloads } from './minecraft-downloads.ts';
import { isPortableSaveName } from './saved-worlds.ts';

const centralRepositories = ['https://repo.maven.apache.org/maven2/', 'https://repo1.maven.org/maven2/'];

export async function installMinecraftLibraries(
  libraries: ResolvedLibrary[],
  folder: MinecraftFolder,
  downloads: MinecraftDownloads,
) {
  downloads.signal.throwIfAborted();
  if (libraries.some(({ download }) => !download.path.split('/').every(isPortableSaveName))) {
    throw new Error('Minecraft returned an invalid library path.');
  }
  const work = libraries
    .filter(({ download }) => download.sha1)
    .map(({ download }) => {
      const artifact = download.path.split('/').map(encodeURIComponent).join('/');
      return downloads.install(
        download,
        folder.getLibraryByPath(download.path),
        centralRepositories.map((repository) => repository + artifact),
      );
    });
  const legacy = libraries.filter(({ download }) => !download.sha1);
  if (legacy.length)
    work.push(installResolvedLibrariesTask(legacy, folder, { dispatcher: downloads.dispatcher }).startAndWait());
  for (const result of await Promise.allSettled(work)) if (result.status === 'rejected') throw result.reason;
}
