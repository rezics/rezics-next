import {
  nativeSaveDirectory,
  nativeSaveFormat,
  sameNativeBuild,
  type OpenSourceArtifact,
} from '@rezics/launcher-contract';

export function managedSaveDirectory(artifact?: OpenSourceArtifact) {
  const saves = artifact?.saves;
  if (!saves) return;
  if (
    !nativeSaveDirectory.test(saves.directory) ||
    !nativeSaveFormat.test(saves.format) ||
    typeof saves.portable !== 'boolean'
  )
    throw new Error('The installed game has an invalid save declaration.');
  return saves.directory;
}

// Public build proofs contain only file identities. Reusing an installation also
// requires the same publisher-declared destination and portability contract.
export function sameManagedBuild(left: OpenSourceArtifact, right: OpenSourceArtifact) {
  return (
    sameNativeBuild(left, right) &&
    left.saves?.directory === right.saves?.directory &&
    left.saves?.format === right.saves?.format &&
    left.saves?.portable === right.saves?.portable
  );
}
