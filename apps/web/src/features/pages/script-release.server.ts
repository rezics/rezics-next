import type { KernelClient } from '@rezics/client';
import { factValues, readCatalogueFiles } from '@rezics/distribution/catalogue';
import { maxCatalogueLocations } from '@rezics/distribution/catalogue-files';
import { kernelCatalogue, subjectIdPattern } from '@rezics/client/distribution';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';

export const scriptReleasePath = '/api/connect/script-release';

// Disclose current anonymous catalogue evidence only. The server never fetches a publisher URL.
export async function scriptRelease(request: Request, anonymous: () => KernelClient) {
  const headers = { 'cache-control': 'private, no-store' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
  const params = new URL(request.url).searchParams;
  const id = params.get('id');
  const raw = params.get('offset');
  const offset = Number(raw);
  const pageSize = 12;
  if (
    !id ||
    !subjectIdPattern.test(id) ||
    params.size !== (raw === null ? 1 : 2) ||
    (raw !== null && raw !== String(offset)) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= maxCatalogueLocations ||
    offset % pageSize !== 0
  ) {
    return new Response(null, { status: 400, headers });
  }
  const absent = () => new Response(null, { status: 404, headers });
  try {
    const reader = kernelCatalogue(anonymous(), {
      context: PAGE_GLOBAL_CONTEXT,
      language: 'en',
      optional: 'none',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]),
    });
    const release = await reader.get(id);
    if (release?.type !== 'rezics:PackageRelease' || release.incomplete?.length) return absent();
    const parents = factValues(release, 'rezics:releaseOfPackage');
    const versions = factValues(release, 'rezics:versionLabel');
    if (
      parents.length !== 1 ||
      versions.length !== 1 ||
      !/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(versions[0]!) ||
      factValues(release, 'rezics:requires').length
    )
      return absent();
    const parent = await reader.get(parents[0]!, 'solve');
    if (parent?.type !== 'rezics:Package' || parent.release !== release.release) return absent();
    const { files, partial } = await readCatalogueFiles(reader, release);
    if (partial) return absent();
    const sources = files.flatMap((file) =>
      file.locations.flatMap((item) => {
        if (item.status !== 'complete' || item.size > 65536 || !new URL(item.url).pathname.endsWith('.user.js'))
          return [];
        return [{ file: file.id, url: item.url, sha256: item.sha256, size: item.size }];
      }),
    );
    const after = await reader.get(id);
    if (
      after?.revision !== release.revision ||
      after.release !== release.release ||
      after.incomplete?.length ||
      offset >= sources.length
    )
      return absent();
    return Response.json(
      {
        id,
        revision: release.revision,
        name: parent.label,
        packageId: parent.id,
        version: versions[0],
        offset,
        sources: sources.slice(offset, offset + pageSize),
        next: offset + pageSize < sources.length ? offset + pageSize : null,
      },
      { headers },
    );
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
