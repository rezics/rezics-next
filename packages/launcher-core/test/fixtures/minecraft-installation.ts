import { createHash } from 'node:crypto';
import { join } from 'node:path';
import type { MinecraftInstallation } from '../../src/minecraft-launch-metadata.ts';
import { writeJson } from '../../src/storage.ts';

export function preparedFixture(versionId: string, javaMajor = 21, javaRuntime?: string): MinecraftInstallation {
  return {
    versionId,
    javaMajor,
    launchMetadata: [{ id: versionId, sha256: createHash('sha256').update(versionId).digest('hex') }],
    ...(javaRuntime && { javaRuntime }),
  };
}

export async function pinFixture(resources: string, profile: { id: string; javaVersion: { majorVersion: number } }) {
  const { id, javaVersion } = profile;
  const sha256 = createHash('sha256').update(JSON.stringify(profile)).digest('hex');
  await writeJson(join(resources, 'versions', id, `${id}.json`), profile);
  await writeJson(join(resources, 'launch-metadata', `${sha256}.json`), profile);
  return { versionId: id, javaMajor: javaVersion.majorVersion, launchMetadata: [{ id, sha256 }] };
}
