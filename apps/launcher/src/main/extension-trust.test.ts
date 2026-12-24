import { reviewExtensionPermissions, type ExtensionManifest } from '@rezics/launcher-contract';
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { developExtension } from '../../scripts/extension-dev';

test('a new watcher cannot silently replace an installed copy with a collection or a panel replacement', async () => {
  const file = join(import.meta.dir, '../../../../examples/launcher/extensions/shelves/manifest.json');
  const previous: ExtensionManifest = {
    schemaVersion: 1,
    id: 'example.stars',
    name: 'Stars',
    version: '1.0.0',
    contributes: {
      games: [{ id: 'stars', title: 'Stars', executable: 'Stars.exe' }],
      surfaces: [
        {
          id: 'overview',
          title: 'Stars',
          game: 'example.stars/stars',
          slot: 'overview',
          mode: 'extend',
          blocks: [{ kind: 'text', text: 'Stars' }],
        },
      ],
    },
  };
  for (const expansion of ['collection', 'replace']) {
    const manifest = structuredClone(previous);
    if (expansion === 'collection') manifest.contributes.games![0]!.collection = true;
    else manifest.contributes.surfaces![0]!.mode = 'replace';
    const requests: string[] = [];
    await expect(
      developExtension(
        file,
        async ({ command }) => {
          requests.push(command);
          if (command !== 'preview-extension') throw new Error('Unexpected install.');
          return {
            value: {
              manifest,
              replaces: { version: previous.version, enabled: true, identical: false },
              revision: 'reviewed',
              source: { kind: 'file', sha256: 'a'.repeat(64) },
              permissions: reviewExtensionPermissions(manifest, previous),
            },
          };
        },
        AbortSignal.timeout(2000),
      ),
    ).rejects.toThrow('Review and install expanded permissions');
    expect(requests).toEqual(['preview-extension']);
  }
});
