import { basename, dirname, extname } from 'node:path';
import { fileInfo } from './storage.ts';
import { inspectVisualNovelInstallation as inspectRenpyAndKirikiri } from './visual-novel.ts';
import { unknownVisualNovel, type LocalVisualNovelInspection } from './visual-novel-metadata.ts';
import { inspectNscripter } from './visual-novel-nscripter.ts';
import { inspectTyrano } from './visual-novel-tyrano.ts';

const providers = [
  { runtime: /^nw(?:\.exe)?$/iu, inspect: inspectTyrano, root: (executable: string) => dirname(executable) },
  {
    runtime: /^(?:onscripter|nscripter|nscr)(?:\.exe)?$/iu,
    inspect: inspectNscripter,
    root: (_: string, working: string) => working,
  },
];

export function isVisualNovelRuntime(name: string) {
  return providers.some(({ runtime }) => runtime.test(name));
}

export async function inspectVisualNovelInstallation(
  executable: string,
  directory: string,
): Promise<LocalVisualNovelInspection> {
  const existing = await inspectRenpyAndKirikiri(executable, directory);
  if (existing.metadata.engine !== 'unknown') return existing;
  const name = basename(executable);
  const named = providers.find(({ runtime }) => runtime.test(name));
  if (
    !named &&
    (extname(name).toLowerCase() !== '.exe' ||
      /^(?:unins\d*|uninstall|setup|crashpad_handler|config|settings)\.exe$/iu.test(name))
  )
    return existing;
  let result: LocalVisualNovelInspection | undefined;
  for (const provider of named ? [named] : providers) {
    const base = provider.root(executable, directory);
    if (!(await fileInfo(base))?.isDirectory()) continue;
    const match = await provider.inspect(base, Boolean(named));
    if (!match) continue;
    // A renamed executable in a mixed folder has no reliable association with either package.
    if (result) return unknownVisualNovel();
    result = match;
  }
  return result ?? existing;
}
