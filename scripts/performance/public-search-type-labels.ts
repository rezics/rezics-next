import { chooseLabel } from '../../packages/definitions/src/language.ts';
import type { Release } from '../../packages/definitions/src/portable.ts';
import { releaseDigest } from '../../packages/definitions/src/release-digest.ts';

/** Build the expectations from the Definitions release installed in the paired fixture. */
export function publicTypeLabelReference(release: Release, expectedDigest: string) {
  if (releaseDigest(release) !== expectedDigest) throw new Error('Definitions release digest differs from the fixture');
  const byLanguage = Object.fromEntries(
    [['zh-Hant', 'en'], ['en']].map((languages) => [
      languages.join(','),
      Object.fromEntries(
        Object.entries(release.types).map(([id, type]) => {
          const label = chooseLabel(type.labels ?? {}, languages);
          return [id, label ? { [label.language]: label.value } : {}];
        }),
      ),
    ]),
  );
  return { release: expectedDigest, byLanguage };
}

if (import.meta.main) {
  const [path, digest] = Bun.argv.slice(2);
  if (!path || !digest) throw new Error('Supply a Definitions release JSON file and its verified digest');
  console.log(JSON.stringify(publicTypeLabelReference(await Bun.file(path).json(), digest)));
}
