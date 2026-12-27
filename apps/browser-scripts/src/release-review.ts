import { compareReleases, fileLimit, readRelease, sameRelease } from './release.ts';

function parseSource(source: string) {
  if (typeof source !== 'string' || source.length > fileLimit) return;
  try {
    return readRelease(source);
  } catch {
    // Parser diagnostics can contain text from the supplied file.
    return;
  }
}

/** Review supplied source only. No catalogue access, permission request or execution. */
export function reviewRelease({ source, installedSource }: { source: string; installedSource?: string }) {
  const candidate = parseSource(source);
  if (!candidate) return { ok: false, reason: 'invalid-candidate' } as const;
  const installed = installedSource === undefined ? undefined : parseSource(installedSource);
  if (installedSource !== undefined && !installed) return { ok: false, reason: 'invalid-installed' } as const;
  if (installed && installed.packageId !== candidate.packageId)
    return { ok: false, reason: 'different-package' } as const;
  if (installed && sameRelease(candidate, installed) && candidate.source !== installed.source)
    return { ok: false, reason: 'version-conflict' } as const;
  return { ok: true, ...compareReleases(candidate, installed) } as const;
}
